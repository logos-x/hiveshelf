---
name: hiveshelf-feature
description: Implement or change HiveShelf product features across shared Zod contracts, NestJS modules, Prisma persistence and Next.js pages. Use for feature work or bug fixes crossing these boundaries; use dedicated upstream skills for isolated framework or tooling questions.
---

# HiveShelf feature workflow

Read [root AGENTS.md](../../../AGENTS.md) first. Run commands from the repository
root. Scope work to the requested behavior: not every feature needs every package.

## Locate ownership and current behavior

Find the closest existing route, service, schema, UI flow and tests with `rg`.
Read relevant ADR statuses before choosing an approach. Use
[ADR-001](../../../docs/adr/001-modular-monolith-monorepo.md) for module ownership
and [ADR-003](../../../docs/adr/003-shared-package-bundling.md) for package boundaries.
Keep rules in their owning Nest feature and consume explicit exported interfaces.
Avoid cross-feature table access as an incidental shortcut or adding a repository
layer just to match a generic example.

For a bug, identify the failing observable behavior and add a regression test
when meaningful. For a new feature, identify the actor, allowed/denied actions,
state transitions, input/output and repeated-request behavior. Ask only when a
missing product decision blocks implementation; continue independent work where
possible. Do not implement future phases merely because an ADR mentions them.

## Change contracts and persistence where needed

- Shared boundary changes belong in `packages/shared/src`: Zod schemas, inferred
  types, stable error codes and public exports. Keep ORM rows and server-only
  dependencies out. Check API and web consumers, including tests.
- Database changes belong in `apps/api/prisma/schema.prisma` and a new reviewed
  SQL migration. Read [ADR-005](../../../docs/adr/005-prisma-migration-workflow.md)
  and inspect current constraints and `prisma.config.ts`. Use the installed
  Prisma 7 CLI, existing adapter and seed conventions. Review data compatibility,
  backfills and constraints; do not reset a database to get a migration to pass.
  Preserve `apps/api/scripts/load-env.ts` and its precedence: process env →
  API `.env.local` → API `.env` → root `.env`; root `.env.local` is not loaded.
  Keep CLI CA handling in `apps/api/prisma.config.ts` and runtime TLS verification
  and timeouts in `PrismaService`. Generic `dotenv/config` or client-constructor
  examples are not replacements for this setup. Inject the existing service in
  application providers. Use root `pnpm db:*` scripts or, without a wrapper,
  `pnpm --filter @hiveshelf/api exec prisma <command>` so API config is resolved.
- Catalog/reader changes require
  [ADR-006](../../../docs/adr/006-work-edition-model.md): each Work currently has
  at most one Edition; public reads follow `publishedVersionId`, not the latest
  version. Keep internal fields out of public responses.
- Content writes require [ADR-007](../../../docs/adr/007-sanitized-chapter-html.md)
  and `apps/api/src/common/content/chapter-version.writer.ts`. Create immutable
  sanitized snapshots through `createChapterVersion`; change publication pointers
  transactionally. A format version alone does not prove HTML safety.

## Implement the API and web flow

Use `nestjs` and `prisma-client-api` for backend pieces; use `prisma-cli` for
migrations or client generation. Register providers in their owning module,
preserve runtime DI values and map database output to shared contracts. Keep
existing Zod validation, `AppException`/exception filter, HTTP status codes,
request IDs, Origin checks, rate limits and secret redaction consistent. Do not
introduce auth/ORM packages used by unrelated upstream examples.

For auth, read the actual `apps/api/src/auth` services and tests, then
[ADR-008](../../../docs/adr/008-auth-cookie-topology.md). Distinguish implemented
registration/verification from the cookie spike and proposed refresh workflow.
Do not use spike identity/session handling for production features.

For web changes, read [web AGENTS.md](../../../apps/web/AGENTS.md) and the relevant
installed Next.js docs; use `vercel-react-best-practices` for applicable performance
choices. Reuse UI primitives and existing server/client fetching conventions.
Keep browser calls on `/api/*`, upstream URLs server-only, user data out of shared
caches and CSP nonce HTML out of static/shared caches. Preserve loading, empty,
error and success states appropriate to the feature. Follow
[i18n guidance](../../../docs/i18n.md) for messages, metadata and locale-aware links.
Preserve the request nonce from `apps/web/src/proxy.ts` through the locale
layout to `next-themes`; reuse the current `ThemeProvider`. Any new inline script
needs that request's nonce, including hydration/flicker recipes from the React
skill. Do not weaken production CSP with `unsafe-inline` or `unsafe-eval` to run
a nonce-less example.

## Verify affected boundaries

Use [docs/TESTING.md](../../../docs/TESTING.md) and `nestjs-testing` for focused
behavior tests. Preserve the existing database-per-run e2e setup and sequential
file execution instead of adopting the upstream per-file database suggestion.
Cover permissions, malformed input, boundary values and repeated state-changing
requests where relevant. Use Testing Library roles/names for interactive UI.

Build shared and generate Prisma before direct consumer commands when needed.
Run affected package lint/typecheck/tests; broaden to both consumers when shared
contracts change. Validate new migrations on an appropriate isolated local DB.
Run i18n checks for translation changes and web build/runtime checks when routing,
Server Components, rendering or fetching changes. Use an available browser for
interaction/layout verification; report when browser verification is unavailable.
Playwright is not currently installed; do not assume its runner exists.

If task dependencies, exports, build-time env or CI change, load `turborepo` and
read installed Turbo docs before editing configuration. Keep implementation docs
and ADRs aligned when behavior or architectural decisions change, retaining their
actual acceptance status. When changing skills or formatter configuration,
preserve the six upstream exclusions in [root .prettierignore](../../../.prettierignore)
and verify vendored files against `.agents/skills.sources.json`. Keep this local
skill and the manifest formattable. Finish by stating the behavior delivered,
checks run and any unresolved prerequisites or limitations.
