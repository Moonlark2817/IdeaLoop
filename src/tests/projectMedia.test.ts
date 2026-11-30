import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unlink } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import { createTestApp } from './helpers/testApp.js';

test('Project Media API integration tests', async (t) => {
  const app = await createTestApp(t);

  const owner = await app.createUser('MediaOwner');
  const visitor = await app.createUser('MediaVisitor');
  const project = await app.createProject(owner.id);

  const endpoint = `/api/projects/${project.id}/media`;

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64'
  );

  let uploadedUrl = '';

  async function upload(
    token?: string,
    validImage = true
  ) {
    const form = new FormData();

    const image = validImage
      ? new Blob([new Uint8Array(png)], {
          type: 'image/png'
        })
      : new Blob(['Invalid image content'], {
          type: 'image/png'
        });

    form.append('image', image, 'test.png');

    const response = await fetch(
      `${app.base}${endpoint}`,
      {
        method: 'POST',
        headers: token
          ? { Authorization: `Bearer ${token}` }
          : {},
        body: form
      }
    );

    return {
      status: response.status,
      body: await response.json()
    };
  }

  t.after(async () => {
    if (uploadedUrl) {
      await unlink(
        resolve(
          process.cwd(),
          'uploads',
          'project-images',
          basename(uploadedUrl)
        )
      ).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  });

  await t.test('GET returns an empty gallery', async () => {
    const response = await app.request('GET', endpoint);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.media, []);
  });

  await t.test('POST requires authentication', async () => {
    const response = await upload();

    assert.equal(response.status, 401);
  });

  await t.test('POST rejects non-owner uploads', async () => {
    const response = await upload(visitor.token);

    assert.equal(response.status, 403);
    assert.equal(
      response.body.error.message,
      'You can only upload images to your own projects'
    );
  });

  await t.test('POST rejects invalid image content', async () => {
    const response = await upload(owner.token, false);

    assert.equal(response.status, 400);
  });

  await t.test('Rejected uploads leave gallery empty', async () => {
    const response = await app.request('GET', endpoint);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.media, []);
  });

  await t.test('POST accepts valid owner image upload', async () => {
    const response = await upload(owner.token);

    if (response.status === 201) {
      uploadedUrl = response.body.media.media_url;
    }

    assert.equal(response.status, 201);
    assert.equal(response.body.media.project_id, project.id);
    assert.equal(response.body.media.media_type, 'image');
    assert.equal(response.body.media.content_type, 'image/png');

    assert.match(
      uploadedUrl,
      /^\/uploads\/project-images\/[a-f0-9-]+\.png$/
    );
  });

  await t.test('GET returns uploaded media publicly', async () => {
    const response = await app.request('GET', endpoint);

    assert.equal(response.status, 200);
    assert.equal(response.body.media.length, 1);
    assert.equal(
      response.body.media[0].media_url,
      uploadedUrl
    );
  });

  await t.test('Uploaded image is publicly accessible', async () => {
    assert.ok(uploadedUrl);

    const response = await fetch(
      `${app.base}${uploadedUrl}`
    );

    assert.equal(response.status, 200);
    assert.match(
      response.headers.get('content-type') ?? '',
      /image\/png/
    );

    const received = Buffer.from(
      await response.arrayBuffer()
    );

    assert.deepEqual(received, png);
  });

  await t.test('GET rejects nonexistent projects', async () => {
    const response = await app.request(
      'GET',
      '/api/projects/999999/media'
    );

    assert.equal(response.status, 404);
  });

  await t.test('GET rejects invalid project IDs', async () => {
    const response = await app.request(
      'GET',
      '/api/projects/invalid/media'
    );

    assert.equal(response.status, 400);
  });
});
