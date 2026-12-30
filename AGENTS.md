# Working in HiveShelf

HiveShelf is a community ebook application. Read the nearest `AGENTS.md`, the
relevant existing implementation, and the linked project docs before changing a
feature. Keep changes within the requested scope.

## Architecture and sources of truth

- `apps/api`: NestJS REST API, organized as a modular monolith. Keep business
  rules in their owning feature and expose deliberate module interfaces; avoid
  reaching into another feature's internal services or tables without reviewing
  ownership. Do not introduce microservices or a repository layer by default.
- `apps/web`: Next.js App Router with React, next-intl, Tailwind and Base UI/shadcn.
  Follow [its agent rules](apps/web/AGENTS.md) and read the relevant bundled
  `apps/web/node_modules/next/dist/docs/` pages before writing Next.js code.
- `packages/shared`: public Zod contracts, types, enums and pure logic only.
  No NestJS, Next.js, React, DOM or Prisma dependencies. Consumers import from
  `@hiveshelf/shared`, never its internal source or dist paths. Preserve the
  tsup CJS/ESM/declaration exports and side-effect-free behavior.
- `packages/config`: shared TypeScript, lint and formatting configuration.
- [ADR-001](docs/adr/001-modular-monolith-monorepo.md) and
  [ADR-003](docs/adr/003-shared-package-bundling.md) define accepted architecture.
  Other ADRs may still be **Proposed**: inspect their status and current code;
  do not present a proposal or an auth spike as completed production behavior.
  Explain material code/doc conflicts before making an architectural change.

## Tooling and verification

Use Node from `.nvmrc` and pnpm from root `package.json#packageManager`.
Use existing workspace scripts and `workspace:*` dependencies; do not introduce
another package manager or run floating framework upgrade commands for a task.

Run commands from the repository root:

| Purpose                               | Command                                                                     |
| ------------------------------------- | --------------------------------------------------------------------------- |
| Development                           | `pnpm dev`                                                                  |
| Shared output for direct app commands | `pnpm --filter @hiveshelf/shared build`                                     |
| Prisma client                         | `pnpm db:generate`                                                          |
| Workspace checks                      | `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`                    |
| API unit tests                        | `pnpm --filter @hiveshelf/api test:unit`                                    |
| API HTTP e2e with PostgreSQL          | `pnpm --filter @hiveshelf/api test:e2e`                                     |
| Storage/email integration             | `pnpm --filter @hiveshelf/api test:int`                                     |
| Web or shared tests                   | `pnpm --filter @hiveshelf/web test`, `pnpm --filter @hiveshelf/shared test` |
| Translation consistency               | `pnpm --filter @hiveshelf/web i18n:check`                                   |

Choose checks for the changed behavior and affected consumers. Root Turbo tasks
build dependencies and generate Prisma where configured; direct package commands
may require the shared build and client generation first. Web typecheck runs
`next typegen`, which loads Next config and needs valid web environment settings.
Report checks actually run, failures and unavailable infrastructure. Do not claim
that lint/typecheck establishes runtime or browser correctness.

## Project conventions that override generic skill examples

- Preserve the shared request/response schemas and `ApiError` contract, including
  error codes and request IDs. Reuse the existing validation/error path for the
  route; do not replace it with newer decorator APIs without checking the
  installed Nest minor version and contract compatibility.
- API code is ESM. Follow nearby `.ts`/`.js` imports supported by the configured
  compiler (`rewriteRelativeImportExtensions`) and preserve runtime DI tokens.
  Existing code uses explicit `@Inject`; do not rewrite imports throughout the
  repo merely to match an upstream example.
- Retain Prisma/PostgreSQL, the existing auth services, `nestjs-pino`, storage
  and email adapters. A skill's first-party package recommendation does not
  authorize replacing these or linking external observability services.
- Preserve [the API env loader](apps/api/scripts/load-env.ts): process env takes
  precedence over `apps/api/.env.local`, then `apps/api/.env`, then root `.env`.
  API/Prisma do not load root `.env.local`; web loads its own env files. Do not
  replace this loader with a generic `dotenv/config` example. Preserve the
  migration CA handling in [prisma.config.ts](apps/api/prisma.config.ts) and
  runtime TLS verification/timeouts in
  [PrismaService](apps/api/src/prisma/prisma.service.ts). Inject the existing
  `PrismaService` in application providers instead of constructing extra clients
  or pools. From root, use `pnpm db:*` scripts; for commands without a wrapper,
  use `pnpm --filter @hiveshelf/api exec prisma <command>` to resolve API config.
- Browser requests use same-origin `/api/*`; Next rewrites to server-only
  `API_INTERNAL_URL`. Preserve Origin checks, auth rate limits, cookie behavior
  and log redaction. Check [ADR-008](docs/adr/008-auth-cookie-topology.md) and
  [deployment guidance](docs/DEPLOYMENT.md) for proposal and hosting limitations.
  Do not share user-specific cached results or cache HTML containing a CSP nonce.
- Preserve the CSP/nonce flow from [proxy](apps/web/src/proxy.ts) through the
  locale layout to `next-themes`. Reuse the existing `ThemeProvider` for theme
  behavior. Inline-script examples in React skills must carry the current
  request's nonce; do not copy nonce-less hydration scripts or weaken CSP with
  `unsafe-inline`/`unsafe-eval` to make them run in production.
- Keep UI translations and locale-aware navigation consistent with
  [docs/i18n.md](docs/i18n.md). UI locale does not change a book's content language.

## Data and tests

Follow [README](README.md), [testing](docs/TESTING.md) and the implemented
[migration workflow](docs/adr/005-prisma-migration-workflow.md).
Schema changes include reviewed SQL migrations; do not edit shared/applied
migrations or substitute `db push`. Use `pnpm db:migrate` locally and
`pnpm db:deploy` for existing migrations. Do not commit generated Prisma output.
Resetting data is not routine validation; inspect the target and obtain explicit
authorization for destructive operations. Never overwrite existing env files.

API e2e uses the guarded loopback base DB `hiveshelf_test`, a temporary
`hiveshelf_test_<uuid>` database per run, migrations and idempotent seed in global
setup, cleanup in teardown, and `fileParallelism: false`. Preserve this workflow
instead of adopting a generic database-per-file recipe. Use unique fixtures;
do not run tests that write shared fixtures with `it.concurrent`.

Tests use Vitest, API Supertest and web Testing Library. Browser e2e with
Playwright is planned, not currently installed. Cover changed permissions,
validation, state transitions and idempotency where relevant. Keep test doubles
for external services in unit tests; jsdom does not verify layout or replace a
real browser, and async Server Components need an appropriate test strategy.

For catalog/content changes, consult [ADR-006](docs/adr/006-work-edition-model.md)
and [ADR-007](docs/adr/007-sanitized-chapter-html.md): public reads follow published
version pointers and visibility rules. Create chapter snapshots through the
existing `createChapterVersion` writer; do not bypass sanitization through raw
SQL, nested writes or direct model writes.

## Skills and delivery

Project skills live in `.agents/skills/`. Use `hiveshelf-feature` for feature
work spanning contracts, API, web or persistence. Load only the relevant upstream
skills: `nestjs`, `nestjs-testing`, `prisma-client-api`, `prisma-cli`,
`vercel-react-best-practices`, `turborepo`. Apply performance rules when they fit
the task; do not add caches, memoization or dependencies without a concrete need.

Upstream files are vendored intact with licenses and pinned commits/file hashes
in [.agents/skills.sources.json](.agents/skills.sources.json). Keep project-specific
adaptations here or in `hiveshelf-feature`. On update, review upstream changes,
relative links, version assumptions and hashes; do not blindly overwrite.
[.prettierignore](.prettierignore) excludes exactly the six upstream skill
directories from root formatting and lint-staged's Prettier invocation. Keep
those exclusions when updating tooling; do not bypass them with an alternate
ignore file. `hiveshelf-feature`, this file and the source manifest remain
subject to formatting. Verify upstream hashes after skill or formatter changes.
Some upstream text refers to sibling skills outside this selected set (for
example `nestjs-feature` or `prisma-orm-setup`). They are not installed. Use the
existing implementation and official version-matched docs; if a missing recipe
is necessary, inspect it at the pinned upstream commit before proposing an
additional skill. Do not auto-install the rest of a bundle.

Follow [CONTRIBUTING](docs/CONTRIBUTING.md) for branches and PRs. Summarize behavior
changed, architectural choices, verification and remaining limitations.
