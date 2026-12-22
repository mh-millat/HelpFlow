# Local development

## Requirements

- Node.js 24 or newer and npm 11 or newer.
- Docker Desktop with Docker Compose v2 for local PostgreSQL and Redis.

The Docker services bind to `127.0.0.1` only. `.env.example` contains local-only development credentials; do not reuse them outside a local environment.

## Start the workspace

1. Copy `.env.example` to `.env` in the repository root. Copy `apps/web/.env.example` to `apps/web/.env.local` if you need a web-specific API URL; the default is `http://localhost:4000`.
2. Install the locked workspace dependencies:

   ```sh
   npm ci
   ```

3. Start PostgreSQL with pgvector and Redis:

   ```sh
   npm run services:up
   ```

4. Generate the Prisma client and validate the schema:

   ```sh
   npm run db:generate
   npm run db:validate
   ```

5. Apply the repository migrations to the local database:

   ```sh
   npm run db:migrate:deploy
   ```

6. Start the API and web app:

   ```sh
   npm run dev
   ```

Open `http://localhost:3000`. The dashboard foundation calls the NestJS API at `http://localhost:4000/health` and `/ready`. The readiness endpoint checks PostgreSQL and Redis and does not return connection details.

## Useful commands

```sh
npm run dev:api
npm run dev:web
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
npm run check:compose
npm run services:down
```

`/health` reports whether the API process is serving requests. `/ready` returns HTTP 200 only when PostgreSQL and Redis respond; it returns HTTP 503 otherwise. The repository includes migrations for the implemented product schema. For a local schema change, create a migration with `npm run db:migrate:dev`, then commit the schema and migration together. Use `npm run db:migrate:deploy` to apply committed migrations.

## Configuration

The API validates its required `NODE_ENV`, `API_PORT`, `WEB_ORIGIN`, `DATABASE_URL`, and `REDIS_URL` settings at startup, along with optional email sink, storage, scanner, AI, webhook, MFA, and OIDC settings when supplied. It reports invalid variable names without printing values. Prisma 7 uses the PostgreSQL driver adapter and the repository's `prisma7.config.ts`; it reads the root `.env` file in local development. The web workspace validates `NEXT_PUBLIC_API_URL` at Next.js startup/build, defaults it to `http://localhost:4000`, and rejects invalid URLs or embedded credentials. It is browser-visible and must never contain secrets.

### Local PostgreSQL and Redis

The root `.env.example` values match the PostgreSQL and Redis services in `docker-compose.yml`. PostgreSQL is available on host port `15432` and container port `5432`; Redis uses port `6379`. Start them with `npm run services:up`; Compose binds both ports to loopback. Keep the local database password local and replace the example with a different value if you change the Compose service password. Apply the checked-in schema using `npm run db:migrate:deploy` after `npm run db:generate` and `npm run db:validate`.

### Optional S3-compatible storage

The repository does not start MinIO or another S3-compatible service. The five `S3_*` entries in `.env.example` are commented out so unavailable storage is not implicitly enabled. For local knowledge source and attachment storage, run an S3-compatible service yourself on a private/local interface, create a private bucket, then uncomment and set `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` together in the ignored root `.env`. Use credentials issued by that local service and do not reuse them outside development. Until configured, S3-backed uploads remain unavailable; no storage service or credentials are presumed.

Phase 02 account verification, password resets, and invitations use the provider-independent email adapter with an ignored local development sink at `.local-emails/` (configurable via `EMAIL_SINK_DIR`). In local development (`NODE_ENV=development`), after submitting registration or password reset in the browser, you can open `http://localhost:3000/dev-emails` (backed by `GET http://localhost:4000/api/v1/auth/dev-emails`) to view emails scoped strictly to the address submitted in your current browser session and click the verification or reset link directly. Alternatively, open the generated `.json` message file in `.local-emails/`. Both the sink and preview endpoint are disabled in production (`NODE_ENV=production`). These files contain live bearer tokens and must not be committed or shared. Choose an approved provider before enabling production mail. See [Phase 02 authentication and organizations](phase-02-auth-organizations.md) and its [permission matrix](phase-02-permission-matrix.md).

## Styling boundary

Tailwind CSS 4 is the only CSS framework. Shared tokens and responsive utility styles live in `apps/web/src/app/globals.css`; reusable HelpFlow controls are maintained there without a second CSS framework.

## CI

GitHub Actions uses Node 24, `npm ci`, PostgreSQL with pgvector, and Redis. It runs Prisma generation/schema validation, lint, formatting checks, TypeScript checks, automated tests, and production builds. Provider credentials and production secrets are not used in CI.
