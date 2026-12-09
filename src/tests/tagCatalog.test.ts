import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTestApp } from './helpers/testApp.js';

test('signed-in users can add a tag and reuse the same catalog entry', async t => {
  const { request, createUser } = await createTestApp(t);
  const { token } = await createUser();
  const path = '/api/projects/tags/catalog';
  const name = 'Community Art';
  assert.equal((await request('POST', path, { name })).status, 401);
  for (const invalid of [undefined, ' ', 'x'.repeat(51)]) {
    assert.equal((await request('POST', path, { name: invalid }, token)).status, 400);
  }
  const created = await request('POST', path, { name: ` ${name} ` }, token);
  assert.equal(created.status, 201);
  assert.equal(created.body.tag.name, name);
  const repeated = await request('POST', path, { name }, token);
  assert.equal(repeated.status, 200);
  assert.deepEqual(repeated.body, created.body);
  const catalog = await request('GET', path);
  assert.deepEqual(catalog.body.tags, [created.body.tag]);
});
