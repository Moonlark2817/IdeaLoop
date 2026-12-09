import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestApp } from './helpers/testApp.js';

test('skill catalog creation validates input and reuses existing names regardless of case', async t => {
  const { request, createUser } = await createTestApp(t);
  const user = await createUser();
  const path = '/api/users/skills/catalog';
  assert.equal((await request('POST', path, { name: 'Drawing' })).status, 401);
  for (const invalid of [
    undefined, { name: '  ' }, { name: 'x'.repeat(51) },
    { name: 'Drawing', category: '  ' }, { name: 'Drawing', category: 'x'.repeat(51) },
  ]) {
    assert.equal((await request('POST', path, invalid, user.token)).status, 400, JSON.stringify(invalid));
  }

  const created = await request('POST', path, { name: ' Drawing ' }, user.token);
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.skill, { id: created.body.skill.id, name: 'Drawing', category: 'General' });
  const duplicate = await request('POST', path, { name: 'drawing', category: 'Art' }, user.token);
  assert.equal(duplicate.status, 200);
  assert.deepEqual(duplicate.body, created.body);
  const second = await request('POST', path, { name: 'Painting', category: ' Art ' }, user.token);
  assert.equal(second.status, 201);
  assert.equal(second.body.skill.category, 'Art');
  const listing = await request('GET', path);
  assert.equal(listing.status, 200);
  assert.deepEqual(listing.body.skills, [created.body.skill, second.body.skill]);
});
