import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestApp } from './helpers/testApp.js';

test('learning requests are visible to their participants and only the teacher can resolve them', async t => {
  const { db, request, createUser } = await createTestApp(t);
  const learner = await createUser('Learner');
  const teacher = await createUser('Teacher');
  const outsider = await createUser('Outsider');
  const skill = await db.insertInto('skills').values({ name: 'Drawing', category: 'Art' })
    .returning('id').executeTakeFirstOrThrow();
  await db.insertInto('user_skills').values({
    user_id: teacher.id, skill_id: skill.id, is_open_to_teach: true,
  }).execute();

  const path = '/api/learning-requests';
  const input = { creator_id: teacher.id, skill_id: skill.id, message: '  Teach me  ' };
  assert.equal((await request('POST', path, input)).status, 401);
  for (const invalid of [
    undefined,
    { ...input, creator_id: 'invalid' },
    { ...input, creator_id: 0 },
    { ...input, skill_id: 'invalid' },
    { ...input, skill_id: 0 },
    { ...input, creator_id: learner.id },
    { ...input, message: 42 },
    { ...input, message: 'x'.repeat(2001) },
    { ...input, creator_id: outsider.id },
  ]) {
    assert.equal((await request('POST', path, invalid, learner.token)).status, 400, JSON.stringify(invalid));
  }

  const created = await request('POST', path, input, learner.token);
  assert.equal(created.status, 201);
  const item = created.body.request;
  assert.equal(item.status, 'pending');
  assert.equal(item.message, 'Teach me');
  assert.equal((await request('POST', path, input, learner.token)).status, 409);

  const incoming = await request('GET', `${path}/incoming`, undefined, teacher.token);
  assert.equal(incoming.status, 200);
  assert.deepEqual(incoming.body.requests, [{ ...item, learner_username: learner.username, skill_name: 'Drawing' }]);
  const outgoing = await request('GET', `${path}/outgoing`, undefined, learner.token);
  assert.equal(outgoing.status, 200);
  assert.deepEqual(outgoing.body.requests, [{ ...item, creator_username: teacher.username, skill_name: 'Drawing' }]);
  for (const direction of ['incoming', 'outgoing']) {
    assert.deepEqual((await request('GET', `${path}/${direction}`, undefined, outsider.token)).body, { requests: [] });
  }

  const itemPath = `${path}/${item.id}`;
  const accept = { status: 'accepted' };
  assert.equal((await request('PATCH', itemPath, accept)).status, 401);
  assert.equal((await request('PATCH', itemPath, accept, learner.token)).status, 403);
  assert.equal((await request('PATCH', itemPath, { status: 'pending' }, teacher.token)).status, 400);
  assert.equal((await request('PATCH', itemPath, undefined, teacher.token)).status, 400);
  for (const invalidId of ['invalid', '0']) {
    assert.equal((await request('PATCH', `${path}/${invalidId}`, accept, teacher.token)).status, 400);
  }
  assert.equal((await request('PATCH', `${path}/9999`, accept, teacher.token)).status, 404);
  const accepted = await request('PATCH', itemPath, accept, teacher.token);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.request.status, 'accepted');
  assert.equal((await request('PATCH', itemPath, { status: 'declined' }, teacher.token)).status, 409);

  const next = await request('POST', path, { ...input, message: null }, learner.token);
  assert.equal(next.status, 201);
  assert.equal(next.body.request.message, null);
  const declined = await request('PATCH', `${path}/${next.body.request.id}`, { status: 'declined' }, teacher.token);
  assert.equal(declined.status, 200);
  assert.equal(declined.body.request.status, 'declined');
  const final = await request('GET', `${path}/outgoing`, undefined, learner.token);
  assert.deepEqual(final.body.requests.map(({ status }: { status: string }) => status), ['declined', 'accepted']);
});
