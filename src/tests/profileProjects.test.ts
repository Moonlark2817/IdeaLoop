import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestApp } from './helpers/testApp.js';

test('project discovery filters by creator before paginating', async t => {
  const { request, createUser, createProject } = await createTestApp(t);
  const owner = await createUser('Creator');
  const other = await createUser('OtherCreator');
  const first = await createProject(owner.id);
  await createProject(other.id);
  const second = await createProject(owner.id);
  const path = `/api/projects?user_id=${owner.id}&limit=1&sort=newest`;

  const page = await request('GET', path);
  assert.equal(page.status, 200);
  assert.deepEqual(page.body.projects.map(({ id }: { id: number }) => id), [second.id]);
  assert.equal(page.body.pagination.has_more, true);

  const next = await request('GET', `${path}&offset=1`);
  assert.equal(next.status, 200);
  assert.deepEqual(next.body.projects.map(({ id }: { id: number }) => id), [first.id]);
  assert.equal(next.body.pagination.has_more, false);

  for (const query of ['user_id=0', 'user_id=no', 'user_id=2147483648', 'user_id=1&user_id=2']) {
    assert.equal((await request('GET', `/api/projects?${query}`)).status, 400, query);
  }
});
