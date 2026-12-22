# Local development

## Requirements

- Node.js 24 or newer and npm 11 or newer.
- Docker Desktop with Docker Compose v2 for local PostgreSQL and Redis.

The Docker services bind to `127.0.0.1` only. `.env.example` contains local-only development credentials; do not reuse them outside a local environment.

## Start the workspace

1. Copy `.env.example` to `.env` in the repository root.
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

The API validates `NODE_ENV`, `API_PORT`, `WEB_ORIGIN`, `DATABASE_URL`, and `REDIS_URL` at startup. It reports invalid variable names without printing values. Prisma 7 uses the PostgreSQL driver adapter and the repository's `prisma7.config.ts`; it reads the root `.env` file in local development. `NEXT_PUBLIC_API_URL` is the browser-visible API base URL and must never contain credentials or secrets.

Phase 02 account verification, password resets, and invitations use the provider-independent email adapter with an ignored local development sink at `.local-emails/`. Open the generated message file locally to follow a verification/reset/invitation link. These files contain live bearer tokens and must not be committed or shared. Production startup refuses to use this sink; choose an approved provider before enabling production mail. See [Phase 02 authentication and organizations](phase-02-auth-organizations.md) and its [permission matrix](phase-02-permission-matrix.md).

## Styling boundary

Tailwind CSS 4 utilities and Bootstrap 5 components are both available. Bootstrap is imported into a named CSS cascade layer; Tailwind utilities and HelpFlow tokens control the final responsive design. Shared tokens live in `apps/web/src/app/globals.css`. Avoid importing Bootstrap again in individual components or adding conflicting resets.

## CI

GitHub Actions uses Node 24, `npm ci`, PostgreSQL with pgvector, and Redis. It runs Prisma generation/schema validation, lint, formatting checks, TypeScript checks, automated tests, and production builds. Provider credentials and production secrets are not used in CI.
