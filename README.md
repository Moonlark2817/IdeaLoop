# IdeaLoop

IdeaLoop lets creatives share projects across coding, art, music, writing, and crafts, discover work through tags and skills, and connect through learning and collaboration requests.

This repository contains the Express + TypeScript backend, PostgreSQL schema, and React frontend. Backend source lives in root `src/`; the React frontend lives in `client/`.

The [hosted app](https://idealoop-x0yn.onrender.com/projects) runs on Render. Local development uses the PostgreSQL database configured in your local `.env`, so local and hosted accounts and projects are stored separately.

## What you can do

- Publish, edit, and delete projects with images, tags, and skills. Choose starter catalog entries or add your own from the project form.
- Search and sort public projects, filter for creators seeking collaborators, and participate through threaded comments, likes, and saves.
- Browse community profiles and see each creator's published projects and collaboration status. Your own profile shows **My Projects** and links to **Saved projects**.
- Add skills to your profile and mark them **Open to teach**. To learn from someone, visit their profile and select **Request to Learn** on an offered skill. The **Learning Requests** page shows outgoing requests and lets teachers accept or decline incoming requests.

## Local setup

Requires Node.js 22 or later and a running PostgreSQL instance.

```sh
npm ci
cp .env.example .env
createdb idealoop_db
```

Edit `.env` with your PostgreSQL credentials and set `JWT_SECRET` to a random secret of at least 32 characters. Generate one locally:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Then run:

```sh
npm run db:migrate
npm run dev
```

The API listens on `PORT` (default `5000`). `DATABASE_URL` is required. `NODE_ENV` must be `development`, `test`, or `production`. The API requires `JWT_SECRET`; migrations do not require it. AWS S3 storage is optional and disabled by default; see [object storage setup](docs/object-storage.md).

## Production environment (#72)

Configure these values on the backend service after cloud hosting and PostgreSQL are ready.

| Setting | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Use the platform-injected port. If the platform requires a fixed port, set and route to `5000`. |
| `DATABASE_URL` | Store the production PostgreSQL connection string in the host's secret store. Follow the database provider's TLS requirements and confirm the connection supports both migrations and application queries. |
| `JWT_SECRET` | Generate 32 random bytes encoded as hex with the command above. Store the value in the host's secret store and keep it stable across deploys so existing tokens stay valid. The API requires it, and the migration runner can run without it. |
| `S3_ENABLED` | Leave disabled. The project media API writes to local disk. If the release needs images to survive redeploys, provide persistent storage for the backend's `uploads/` directory or integrate S3 separately. |

The frontend build uses no database credentials, JWT secret, or AWS keys.
`API_PROXY_TARGET` configures the local Vite development server. In production,
configure the frontend host to forward same-origin `/api` requests to Express
before the SPA fallback. If the release serves uploaded images, forward
`/uploads` to Express as well.

The [Render Blueprint](render.yaml) builds the backend and frontend together.
Its start command, `npm run db:migrate && npm start`, applies migrations before
Express starts. Express serves both the React build and the API on one origin.
After deployment, check the commit marked **Live** in Render, then verify
`GET /api/health` and `GET /api/health/ready` both return HTTP 200. Check
`GET /api/projects/tags/catalog` for starter tags such as Photography.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API with automatic restart on edits |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server after building |
| `npm run typecheck` | Check types without generating output |
| `npm test` | Run HTTP and embedded PostgreSQL tests |
| `npm run db:migrate` | Apply pending Kysely migrations |

## Health endpoints

- `GET /api/health`: liveness; returns HTTP 200 independently of the database.
- `GET /api/health/ready`: executes a database query; returns HTTP 200 when connected or HTTP 503 when unavailable. This checks connectivity, not whether migrations have been applied.

```sh
curl http://localhost:5000/api/health
curl http://localhost:5000/api/health/ready
```

JSON request bodies are limited to 1 MB. Unknown routes and errors return `{ "error": { "message": "..." } }`. Production responses hide internal server error details. SIGINT and SIGTERM stop incoming connections and close the database pool; shutdown has a ten-second deadline.

## Backend structure

```text
src/
  app.ts                     Express app factory and health endpoints
  server.ts                  HTTP listener and graceful shutdown
  config/env.ts              Environment parsing and validation
  middleware/errorHandler.ts JSON errors and unknown-route handling
  db/
    connection.ts            PostgreSQL pool and typed Kysely connection
    types.ts                 Database types matching the migrations
    migrate.ts               Kysely migration runner
    migrations/              Schema and account-identity migrations
    run-sql.ts               Migration SQL execution helper
  controllers/               Account, project, comment, engagement, and learning logic
  routes/                    Express API routers
  security/                  Password hashing and JWT helpers
  tests/                     Configuration, HTTP, and database integration tests
```

## Database

See [database setup and ERD](db/README.md). Prefer `npm run db:migrate` for new environments. The raw SQL schema is an alternative initialization method; do not apply both to the same database because they create the same tables without shared migration tracking.

Optional sample data, from the repository root:

```sh
psql -d idealoop_db -f db/seed.sql
```

Seed data assumes a fresh database and uses placeholder password hashes; these users are not usable login accounts. Database types are maintained manually alongside migrations. `updated_at` defaults only set insertion timestamps; future update operations must set it explicitly. Learning requests use `learner_id` and `creator_id` in the actual schema.

Migrations populate the starter tags and skills. The runner supports applying the
catalog migration to deployments that already applied the pending learning-request
uniqueness migration.

## User API

| Method | Endpoint | Access / result |
| --- | --- | --- |
| POST | `/api/users` | Register a user; returns 201 with `{ user, token }` |
| POST | `/api/auth/register` | Alias for user registration |
| POST | `/api/auth/login` | Email/password login; returns `{ user, token }` |
| GET | `/api/users?limit=20&offset=0` | Public profiles, ordered by ID; maximum limit 100 |
| GET | `/api/users/:id` | Public profile |
| GET | `/api/users/me` | Own profile including email; Bearer token required |
| PATCH | `/api/users/:id` | Partial update; account owner only |
| DELETE | `/api/users/:id` | Delete account; account owner only; returns 204 |

Registration accepts `username`, `email`, `password`, and optional `bio` and `avatar_url`. Usernames allow 3–50 letters, digits, or underscores. Passwords require 12–128 characters. Emails are trimmed and lowercased; uniqueness for emails and usernames is case-insensitive. Bio is limited to 2000 characters; avatar URLs must use HTTP(S), contain no credentials, and fit within 512 characters. Nullable profile fields can be cleared with `null`. Unsupported fields are rejected.

Example registration:

```sh
curl -i -X POST http://localhost:5000/api/users \
  -H 'Content-Type: application/json' \
  -d '{"username":"maya_creates","email":"maya@example.com","password":"a-long-demo-password","bio":"Artist and maker"}'
```

Use the returned token for protected requests:

```sh
curl http://localhost:5000/api/users/me \
  -H "Authorization: Bearer YOUR_TOKEN"

curl -X PATCH http://localhost:5000/api/users/1 \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"bio":"Building games and digital art"}'
```

Use the ID returned by registration in place of `1`. PATCH accepts `username`, `email`, `password`, `bio`, and `avatar_url`. Changing email or password also requires `current_password`. Password changes return a replacement token and invalidate all tokens signed for the previous password hash. Tokens expire after one hour; login again to obtain another token. Deleting an account invalidates its tokens and cascades deletion of its related projects, comments, skills, and requests through the existing foreign keys.

Passwords use salted scrypt hashes and are never returned. Public profile responses omit email; authenticated registration/login, `/me`, and update responses include only the owner's email. Validation errors return 400, invalid/missing credentials 401, ownership violations 403, unknown users 404, and duplicate identities 409.

Registration and login share an in-memory limit of 20 requests per IP per 15 minutes. Updates/deletions share a limit of 60 per IP per 15 minutes. Limits reset on restart; multi-instance deployments need a shared limiter store. When deploying behind a reverse proxy, configure Express trust settings for the actual trusted proxy before relying on per-client IP limits. Use HTTPS in deployment and keep JWT secrets out of source control.

Migration `005_user_identity` adds case-insensitive unique indexes without rewriting existing migrations. Existing databases with case-only duplicate usernames or emails must resolve those duplicates before applying it. The raw SQL alternative includes equivalent indexes in `db/modules/05_user_identity.sql`.

Tests run the real migrations and Kysely queries against in-memory PostgreSQL using PGlite. Coverage includes user CRUD, input validation, privacy, authentication, owner-only mutations, password-change token invalidation, duplicate/racing registrations, rate limits, cascading deletes, and the new migration's rollback. No external database is required for tests.


## Project API

Project reads are public. Creation requires a Bearer token; updates and deletion require the project owner.

| Method | Endpoint | Result |
| --- | --- | --- |
| POST | `/api/projects` | 201 with `{ project }` and a Location header |
| GET | `/api/projects?limit=20&offset=0` | `{ projects, pagination: { limit, offset, has_more } }`; ascending ID by default; maximum limit 100 |
| GET | `/api/projects/:id` | `{ project }` |
| PATCH | `/api/projects/:id` | Partial update returning `{ project }` |
| DELETE | `/api/projects/:id` | 204 without a body |

Create accepts required `title` (trimmed, nonempty, at most 150 characters) and `description` (trimmed, nonempty), plus optional `project_url` and `is_seeking_collaborators`. URLs must use HTTP(S), contain no credentials, and fit within 512 characters; null clears the URL. The collaborator flag must be boolean and defaults to false; omitted URLs default to null. The existing 1 MB JSON body limit applies. Ownership comes from the token; IDs, ownership, timestamps, and other unsupported input fields are rejected.

PATCH requires at least one supported field, preserves omitted fields, and refreshes `updated_at`. Responses contain the project record including ownership and timestamps. Validation errors return 400, invalid/missing authentication 401, another owner's project 403, and missing projects 404. Project mutations share a limit of 60 requests per IP per 15 minutes.

```sh
curl -i -X POST http://localhost:5000/api/projects \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"title":"My first project","description":"A creative experiment"}'

curl -X PATCH http://localhost:5000/api/projects/1 \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"is_seeking_collaborators":true,"project_url":"https://example.com"}'
```

Use the ID returned by creation in place of `1`. Deleting a project cascades to its media records, tag/skill assignments, likes, saves, comments (including replies), and project-linked collaboration requests. Shared catalog entries remain available.


### Project discovery (#54)

The public project feed supports searching titles/descriptions, sorting newest or
oldest first, and showing only projects seeking collaborators. Search applies on
form submission; sort/filter changes apply immediately and return to page one.
Clear filters restores newest-first browsing. Applied filters and pagination are
stored in the URL, so sharing, reloading, and browser back/forward retain them.

`GET /api/projects` accepts these optional query parameters alongside `limit`
(default 20, maximum 100) and `offset` (default 0):

| Parameter | Accepted values |
| --- | --- |
| `q` | Trimmed search text, at most 200 characters; empty text means no search |
| `sort` | `newest` or `oldest` |
| `seeking_collaborators` | `true` or `false`; omit to include both |
| `user_id` | Positive creator ID; used by profile project lists |

Search is a case-insensitive literal substring match across title OR description.
Percent signs, underscores, and backslashes are literal characters, not wildcard
operators. Filters combine before pagination. Explicit sorting uses creation time
and ID as a tie-breaker, with null creation times last. Omitting `sort` preserves
ascending-ID API ordering; the React feed explicitly requests `newest` by default.
Malformed/repeated recognized parameters return 400 in the normal JSON error format.

Responses retain existing project fields and add `pagination.has_more`. Next-page
availability is determined using one extra matching row, without a total count.
An exactly full final page correctly returns `has_more: false`.

```sh
curl 'http://localhost:5000/api/projects?q=art&sort=newest&seeking_collaborators=true&limit=20&offset=0'
```

### Catalogs, media, and engagement

| Method | Endpoint | Access and behavior |
| --- | --- | --- |
| GET | `/api/projects/tags/catalog`, `/api/users/skills/catalog` | Public catalogs |
| POST | `/api/projects/tags/catalog`, `/api/users/skills/catalog` | Signed-in users can add a tag by name or a skill by name and optional category |
| GET / PUT | `/api/projects/:id/tags` | Public read; the owner can replace associations using `tag_ids` and `skill_ids` |
| GET / POST | `/api/projects/:id/media` | Public image list; owner upload uses the multipart field `image` for JPEG, PNG, WebP, or GIF up to 5 MiB |
| GET | `/api/projects/:id/engagement` | Public counts, plus the viewer's like and save state when signed in |
| PUT / DELETE | `/api/projects/:id/engagement/like`, `/api/projects/:id/engagement/save` | Signed-in users add or remove their own like or save |
| GET | `/api/saved-projects` | Signed-in user's saved projects, paginated |

### Learning Requests API

All endpoints require a Bearer token. A request targets a skill on another member's
profile that is marked **Open to teach**. Only the recipient may resolve a pending
request. The database enforces one pending request per learner, teacher, and skill.

| Method | Endpoint | Behavior |
| --- | --- | --- |
| POST | `/api/learning-requests` | Create with `creator_id`, `skill_id`, and an optional `message` |
| GET | `/api/learning-requests/incoming`, `/api/learning-requests/outgoing` | List the signed-in user's requests |
| PATCH | `/api/learning-requests/:id` | Set `status` to `accepted` or `declined` |

## Comment API

Comments and replies are publicly readable. Creation requires a Bearer token; only a comment's author can edit or delete it. Project ownership does not grant comment moderation permissions.

All routes use `/api/projects/:projectId/comments` as their base path:

| Method | Suffix | Result |
| --- | --- | --- |
| POST | `/` | 201 with `{ comment }` and a Location header |
| GET | `/?limit=20&offset=0` | `{ comments, pagination: { limit, offset } }` |
| GET | `/:commentId` | `{ comment }` |
| PATCH | `/:commentId` | Content update returning `{ comment }` |
| DELETE | `/:commentId` | 204 without a body |

Create accepts required `content` and optional `parent_comment_id`. Content is trimmed and must be nonempty text; the 1 MB JSON request limit applies. Omitted or null parents create top-level comments. A parent must be a positive integer ID of an existing comment in the same project. Nested replies are supported. PATCH accepts only `content`, updates `updated_at`, and preserves `created_at`. IDs, ownership, project assignment, parent changes, timestamps, and other unsupported fields are rejected as input.

Responses include `id`, `user_id`, `project_id`, `parent_comment_id`, `content`, `created_at`, and `updated_at`. Lists include all comments and replies as a flat array ordered by ascending ID; clients can reconstruct threads using parent IDs. Pagination defaults to limit 20 and offset 0; maximum limit is 100.

Invalid inputs or cross-project parents return 400, missing/invalid authentication 401, another author's mutation 403, and missing projects/comments/parents 404. A comment requested through another project's URL returns 404. Comment mutations share a limit of 60 requests per IP per 15 minutes; reads are not subject to this mutation limiter.

```sh
curl -i -X POST http://localhost:5000/api/projects/1/comments \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"content":"Great project!"}'

curl -X POST http://localhost:5000/api/projects/1/comments \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"content":"Thank you!","parent_comment_id":1}'

curl -X PATCH http://localhost:5000/api/projects/1/comments/1 \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{"content":"Updated comment"}'
```

Replace example project/comment IDs with actual IDs. Deleting a comment permanently deletes all descendant replies, including replies written by other users. Deleting a project removes its comments; deleting an account removes its authored comments and their descendant replies. Unrelated comments remain. No schema migration is required for this API.

## React frontend

The client is based on Charlie (`cschicch`)'s `client/` implementation from
`d7cab9b50d6be693e6da352d156f5deb20232795` on `charlie-sprint2`, merged into main
by PR #90 (`e85722f`). Authentication, comments, and integration tests extend that
merged client; Charlie's original authorship remains in the upstream history.

Run `npm run client:install`, then start the backend with `npm run dev` and the
client with `npm run client:dev` in separate terminals. Visit http://localhost:5173.
Use Node.js 22.12 or later for the frontend tooling.
Copy `client/.env.example` to `client/.env` to override `API_PROXY_TARGET` when the
API runs somewhere other than http://127.0.0.1:5000. Browser requests always use
relative `/api` paths. Never put database credentials or JWT secrets in client files.

Authentication supports registration, login, logout, and session restoration via
`/api/users/me`. Tokens live in session storage (per browser tab), expire according
to the backend, and are removed when the API rejects authenticated requests.
Protected navigation returns to the intended page after login.

Commands: `npm run client:typecheck`, `npm run client:test`, and
`npm run client:build`. Existing root commands continue to run the backend.

The frontend includes public project browsing with pagination, owner-only project
forms/deletion, and threaded comments with posting, replies, editing, and deletion.
Deleting a project or parent comment asks for confirmation and explains cascading
deletion. When a reply's parent is outside the loaded comment range, its context
can be fetched separately. API failures preserve drafts and show actionable errors.

Use Node.js 22.12+ for the frontend tooling. For browser acceptance tests, first run
`npm exec --prefix client -- playwright install chromium`, then `npm run client:e2e`.
The Playwright configuration starts the real Express app on port 5001 with a fresh,
in-memory PGlite database and Vite on port 5174. No PostgreSQL service, `.env`, or
production database credentials are used. Both ports must be free. The harness is
separate from normal server startup and is never used by `npm start`.

Frontend unit/component tests use Vitest, Testing Library, and mocked HTTP responses.
Browser tests cover authentication, project CRUD, comment threads, permissions,
confirmation cancellation, session expiry, direct routes, mobile navigation, and
server failures. Browser artifacts are ignored by Git.

`npm run client:build` writes `client/dist/`. In production, the Express service
serves that build and handles browser-router deep links. API requests use the
same origin. See [production environment](#production-environment-72) for the
Render startup command and deployment checks.


## Object storage (#47)

An optional backend AWS S3 foundation provides private object upload/deletion,
short-lived signed read URLs, and a read-only bucket connectivity check. Enable it
with `S3_ENABLED=true`, `AWS_REGION`, and `S3_BUCKET_NAME`; URL lifetime defaults to
900 seconds through `S3_READ_URL_TTL_SECONDS` (1–3600). The SDK resolves credentials
from your local AWS profile, environment, or deployment IAM role. Database-only
work continues without AWS configuration when storage is disabled.

See [bucket setup, IAM policy, configuration, and service usage](docs/object-storage.md).
Once your bucket and credentials are configured, `npm run storage:check` verifies
bucket access without writing or deleting objects. Automated tests use mocked AWS
calls. The project media API uses local disk storage.

## Backend regression tests, coverage, and CI (#52, #73)

```sh
npm ci
npm test
npm run test:coverage
npm run typecheck
npm run build
```

The backend suite uses Node's test runner, actual Express HTTP requests, and real
Kysely queries/migrations against isolated PGlite databases. It covers authentication
and permissions, project/comment CRUD and discovery, rejected writes preserving
stored data, user-skill replacement rollback and boundaries, shared mutation rate
limits, malformed JWT/password hashes, and HTTP parsing/error responses. Project
media tests use temporary local storage to verify uploads, listing, byte retrieval,
rejections, and file cleanup after a failed database insert. S3 tests
use explicit test credentials and mocked SDK calls/local signing; no AWS account,
external PostgreSQL service, `.env`, or cloud secrets are required.

New HTTP/database regression suites use `src/tests/helpers/testApp.ts`. Each fixture
gets its own database, migrations, app/rate limiters, and ephemeral HTTP port, with
HTTP and database cleanup registered even when assertions fail. The helper also
supports tests of Express middleware through an ephemeral server. Its single-client
PGlite adapter is for sequential regression checks, not assertions about real
multi-connection PostgreSQL concurrency. Existing suites remain intact.

`npm run test:coverage` runs the same backend test files with c8 and writes terminal,
HTML (`coverage/index.html`), and LCOV (`coverage/lcov.info`) reports. Reports and raw
coverage data are ignored by Git. `.c8rc.json` includes unvisited files when measuring
app setup, controllers, routes, middleware, security, configuration, and the S3
service. It excludes test/helpers, database code and migrations, type-only files,
server/process startup, and the storage-check CLI entrypoint. Those exclusions keep
the report focused on application logic; migrations and the CLI still execute in
integration tests. The coverage command fails below 95% overall line coverage or
90% overall branch coverage.
High coverage does not replace the behavior assertions or prove live AWS behavior.

The backend GitHub Actions workflow (`.github/workflows/backend.yml`) runs for PRs
into `main` and pushes to `main` or `mokshil`. Its Node.js 22/24 matrix installs the
root lockfile with `npm ci`, checks types, builds, and runs the coverage suite.
Coverage artifacts are uploaded separately for each Node version and retained for
14 days. Test failures fail the job even though artifact upload still runs. The
workflow uses read-only repository permissions and requires no cloud/database
secrets. Hosted workflow results become available after the workflow is pushed.

A regression test exposed a skill-ID validation gap: values above PostgreSQL's
integer range previously reached the database and returned 500. They now return
400 before any replacement occurs, and existing assignments remain unchanged.
