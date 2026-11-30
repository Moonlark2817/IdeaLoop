import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { sql } from 'kysely';
import { createTestApp } from './helpers/testApp.js';

// Minimal signatures for the formats recognized by the upload controller.
const images = [
  { type: 'image/jpeg', extension: 'jpg', bytes: new Uint8Array([255, 216, 255]) },
  { type: 'image/png', extension: 'png', bytes: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]) },
  { type: 'image/webp', extension: 'webp', bytes: new TextEncoder().encode('RIFF\0\0\0\0WEBP') },
  { type: 'image/gif', extension: 'gif', bytes: new TextEncoder().encode('GIF89a') },
];

async function mediaFixture(t: TestContext) {
  const uploadRoot = await mkdtemp(join(tmpdir(), 'idealoop-media-'));
  const app = await createTestApp(t, true, uploadRoot).catch(async error => {
    await rm(uploadRoot, { recursive: true, force: true });
    throw error;
  });
  t.after(() => rm(uploadRoot, { recursive: true, force: true }));
  const owner = await app.createUser('MediaOwner');
  const project = await app.createProject(owner.id);
  const path = `/api/projects/${project.id}/media`;

  function upload(body: FormData, token?: string, endpoint = path) {
    return fetch(app.base + endpoint, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body,
    });
  }

  return { ...app, uploadRoot, owner, project, path, upload };
}

function imageForm(...blobs: Blob[]) {
  const form = new FormData();
  for (const blob of blobs) form.append('image', blob, 'test-image');
  return form;
}

test('project media uploads persist, serve original bytes, and list images in project order', async t => {
  const { db, base, owner, project, path, request, upload, createProject } = await mediaFixture(t);
  assert.deepEqual((await request('GET', path)).body, { media: [] });
  const otherProject = await createProject(owner.id);
  await db.insertInto('project_media').values([
    { project_id: project.id, media_url: '/sample-video', media_type: 'video' },
    { project_id: otherProject.id, media_url: '/other-image', media_type: 'image' },
  ]).execute();

  const uploadedIds: number[] = [];
  for (const [displayOrder, image] of images.entries()) {
    const response = await upload(imageForm(new Blob([image.bytes], { type: image.type })), owner.token);
    assert.equal(response.status, 201);
    const { media } = await response.json();
    assert.equal(media.project_id, project.id);
    assert.equal(media.media_type, 'image');
    assert.equal(media.content_type, image.type);
    assert.equal(media.display_order, displayOrder);
    assert.match(media.media_url, new RegExp(`^/uploads/project-images/[a-f0-9-]+\\.${image.extension}$`));
    const { content_type, ...record } = media;
    const stored = await db.selectFrom('project_media').selectAll()
      .where('id', '=', media.id).executeTakeFirstOrThrow();
    assert.deepEqual({ ...stored, created_at: new Date(stored.created_at!).toISOString() }, record);
    uploadedIds.push(media.id);

    const file = await fetch(base + media.media_url);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-type'), content_type);
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), image.bytes);
  }

  const listing = await request('GET', path);
  assert.equal(listing.status, 200);
  assert.deepEqual(listing.body.media.map(({ id }: { id: number }) => id), uploadedIds);
  await db.updateTable('project_media').set({ display_order: -1 })
    .where('id', '=', uploadedIds[3]).execute();
  const reordered = await request('GET', path);
  assert.deepEqual(reordered.body.media.map(({ id }: { id: number }) => id), [
    uploadedIds[3], ...uploadedIds.slice(0, 3),
  ]);
  const otherListing = await request('GET', `/api/projects/${otherProject.id}/media`);
  assert.deepEqual(otherListing.body.media.map(({ media_url }: { media_url: string }) => media_url), ['/other-image']);
});

test('project media rejects invalid requests without writing files or records', async t => {
  const { db, owner, uploadRoot, path, request, upload, createUser } = await mediaFixture(t);
  const other = await createUser('OtherMediaUser');
  const invalidPath = '/api/projects/invalid/media';
  const missingPath = '/api/projects/9999/media';
  const image = new Blob([images[0].bytes], { type: 'image/jpeg' });
  assert.equal((await request('GET', invalidPath)).status, 400);
  assert.equal((await request('GET', missingPath)).status, 404);

  const wrongField = new FormData();
  wrongField.append('attachment', image, 'test-image');
  const cases = [
    { name: 'guest', form: imageForm(image), status: 401 },
    { name: 'non-owner', form: imageForm(image), token: other.token, status: 403 },
    { name: 'invalid ID', form: imageForm(image), token: owner.token, endpoint: invalidPath, status: 400 },
    { name: 'missing project', form: imageForm(image), token: owner.token, endpoint: missingPath, status: 404 },
    { name: 'missing image', form: imageForm(), token: owner.token, status: 400, message: 'Please select an image to upload' },
    { name: 'unsupported MIME type', form: imageForm(new Blob(['text'], { type: 'text/plain' })), token: owner.token, status: 400, message: 'Only JPEG, PNG, WEBP, and GIF images are allowed' },
    { name: 'invalid signature', form: imageForm(new Blob(['text'], { type: 'image/png' })), token: owner.token, status: 400, message: 'The uploaded file is not a valid supported image' },
    { name: 'multiple images', form: imageForm(image, image), token: owner.token, status: 400, message: 'Only one image can be uploaded at a time' },
    { name: 'unexpected file field', form: wrongField, token: owner.token, status: 400, message: 'Only one image can be uploaded at a time' },
    { name: 'oversized image', form: imageForm(new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/jpeg' })), token: owner.token, status: 413, message: 'Image must be 5 MB or smaller' },
  ];

  for (const { name, form, token, endpoint = path, status, message } of cases) {
    const response = await upload(form, token, endpoint);
    assert.equal(response.status, status, name);
    const body = await response.json();
    assert.equal(typeof body.error.message, 'string', name);
    if (message) assert.equal(body.error.message, message, name);
  }
  assert.deepEqual(await readdir(uploadRoot), []);
  assert.deepEqual(await db.selectFrom('project_media').select('id').execute(), []);
});

test('project media removes the uploaded file when inserting its record fails', async t => {
  const { db, owner, uploadRoot, upload } = await mediaFixture(t);
  await sql`
    CREATE FUNCTION reject_media_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'private media insert diagnostic';
    END;
    $$
  `.execute(db);
  await sql`
    CREATE TRIGGER reject_media_insert BEFORE INSERT ON project_media
    FOR EACH ROW EXECUTE FUNCTION reject_media_insert()
  `.execute(db);

  const image = new Blob([images[1].bytes], { type: 'image/png' });
  const response = await upload(imageForm(image), owner.token);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: { message: 'Internal server error' } });
  assert.deepEqual(await db.selectFrom('project_media').select('id').execute(), []);
  assert.deepEqual(await readdir(join(uploadRoot, 'project-images')), []);
});
