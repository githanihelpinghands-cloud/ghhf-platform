# GHHF — Vercel-only test deployment today

## Scope and current decision

Use three Vercel projects and a newly approved managed PostgreSQL database. No persistent-host provisioning, remote-shell connection, worker deployment or backup job is part of today's execution.

**Prepared, not deployed.** No provider resource, credential, account, migration, commit, push or deployment has been created/executed. Existing databases and recovery dumps were not accessed or modified by today's preparation. Financial Activation remains locked. The current 12-phase tracker is `deployment/DEPLOYMENT-TASK.md`; older hosting instructions are superseded for today.

Compilation and mocked adapter tests do not prove a working platform. Actual managed database connectivity and authenticated workflows remain unverified. This runbook is not deployment approval. One explicit owner approval may cover multiple listed actions; do not request confirmation again for actions already covered by that approval.

## Architecture

```text
Public Next.js website on Vercel
       | server-side HTTPS CMS/registration forwarding
       v
Express API on Vercel Node.js Functions ---- TLS ---- Neon PostgreSQL
       ^
       | HTTPS bearer-authenticated requests
Six-role React/Vite dashboard on Vercel

Deferred: broadcast worker, timers, browser/PDF generation, filesystem backups.
Redis: not required by the enabled request-only adapter today.
```

Vercel supports an exported Express app and a single Node.js function for its routes. See [Express on Vercel](https://vercel.com/docs/frameworks/backend/express).

## Exact project settings

Set each project's Root Directory separately. Do not deploy the repository root, the deployment directory, a recovery export, or an old qualified snapshot.

| Setting | Public website | Six-role dashboard | API |
|---|---|---|---|
| Root Directory | `apps/GHHF-WEBSITE` | `apps/web` | `apps/api` |
| Framework | Next.js | Vite | Express |
| Node.js | 24.x | 24.x | 24.x |
| Install command | `npm ci` | `npm ci` | `npm ci --omit=dev --ignore-scripts` |
| Build command | `node scripts/vercel-build-guard.mjs GHHF_PUBLIC_API_ORIGIN GHHF_DASHBOARD_ORIGIN && npm run build -- --webpack` | `node scripts/vercel-build-guard.mjs VITE_GHHF_API_ORIGIN && npm run build` | `node scripts/check-build.mjs` |
| Output Directory | Framework default `.next`; leave override unset | `dist` | Leave unset; no static output directory |
| Entry | Next.js App Router | `index.html` | default export from `src/server.js` |

All three have an application-local `vercel.json`. Package manifests and lockfile metadata pin Node 24 without dependency-version upgrades. Website webpack is intentional; do not switch build pipelines during the deadline without validation.

The API function has a prepared 60-second maximum duration, explicit `src/assets/**` inclusion, and browser renderer/worker/seed exclusions. Static tracing estimates approximately 3.3 MB, not a hosted bundle measurement. Tracing reports optional `supports-color`, `pg-native` and `cloudflare:sockets` resolution warnings; runtime import smoke checks pass. Hosted build acceptance must confirm those remain optional. The branding file needs the explicit include rule.

The `.vercelignore` files exclude local environment files, dependency folders and historical build directories. The required public/logo/animation files now live inside the requested application roots. No migration or seed runs during installation, builds or API startup.

## Managed PostgreSQL selection and requirements

**Candidate: a new Neon project with PostgreSQL 16 and a fresh database named `ghhf_live`.** Provision it only after explicit approval, including any associated credential generation and billing. Do not use data import, recovery restore, or a branch copied from a historical business database.

Neon supports `pgcrypto` and SQL-created custom roles. Its managed administrator is not a true PostgreSQL superuser, so the previous bootstrap is incompatible unchanged. Roles created through SQL have a different privilege profile from console-created administrator roles; use the prepared SQL for `app_role`. [Neon roles](https://neon.com/docs/manage/roles), [pgcrypto](https://neon.com/docs/extensions/pgcrypto)

Use:

- A direct TLS provisioning connection, owned by the approved provider administrator, for the approved schema install and owner ceremony only.
- A separate TLS pooled connection authenticated directly as `app_role` for Vercel `DATABASE_URL`. Never put the provider administrator URL into the API project.
- A provider region reasonably close to the selected Vercel function region; actual region choice requires the owner-approved project/plan. No region was provisioned or benchmarked.
- `pgcrypto` installed in `public`, PL/pgSQL, UUID/JSONB/bytea, transactional row locks and ordinary PostgreSQL functions/triggers.
- Original separate NOLOGIN schema/function owner roles and a restricted API login with no role memberships, superuser, role/database creation, replication or RLS bypass.

The runtime pool uses at most two connections per function instance, verified certificates, idle cleanup and existing transaction handling. Per-instance pooling does not cap total serverless connections; configure provider connection/concurrency capacity before wider traffic.

Neon's pooled connections use transaction pooling. Keep request context inside transactions and do not introduce session-level state. Verify that both `current_user` and `session_user` are `app_role`; the API refuses other identities. Use a direct connection for installation. [Neon pooling](https://neon.com/docs/connect/connection-pooling)

### Managed fresh-install candidate

`managed/install.psql` resolves both historical migration streams through a schema-only baseline plus the current reader tail. It imports no TABLE DATA, sequence values, business records or old migration ledger rows.

It differs from the earlier standalone bootstrap by removing the unsupported grant on `pg_catalog.pg_control_system`, avoiding superuser/system-identifier requirements, and using bounded provisioning-role membership for object ownership. Provider-created ADMIN-only membership metadata is distinguished from effective INHERIT/SET authority. Temporary capability memberships and CREATE privileges are removed before completion; the API role's membership check is not weakened.

The original 128 baseline function bodies are byte-for-byte preserved by the generator's parsed-body comparison. The current reader adds the 129th function. The same fixed reference catalogs and **disabled** financial/integration controls are initialized. There are no financial accounts/balances, activated incentive rules, users or other business records.

Prepared order inside one transaction:

1. `001-provider-roles.sql` — empty target/role guards; passwordless NOLOGIN roles and temporary provisioning privileges.
2. `010-schema.sql` — tables, extension, functions, owners, views, constraints, indexes, triggers and ACLs.
3. `012-end-provisioning.sql` — restore schema ACLs and remove temporary membership authority.
4. `015-installation-marker.sql` — new installation provenance; no worker login or worker grant.
5. `020-current-reader.sql` — current notification consent reader.
6. `030-reference-catalogs.sql` — source-defined system catalogs and locked controls only.
7. `040-verify-fresh.sql` — empty business tables/users and finance-lock assertions.
8. `045-finalize.sql` — final provisioning membership isolation assertions.

**This is statically checked, not provider-execution verified.** Ownership transfers, extension placement and grants must pass on the approved empty Neon project before it is accepted. Do not weaken a failing guard to meet the deadline. The migration is atomic; stop on failure and investigate without deleting data.

Only after separate approval for migrations, using a private owner-prepared libpq service definition:

```powershell
Set-Location C:\GHHF-NEXSTACK-V2\deployment\vercel-today-20261223
psql -X "service=ghhf_neon_provisioner" -v ON_ERROR_STOP=1 --single-transaction -f managed/install.psql
if ($LASTEXITCODE -ne 0) { throw 'Managed fresh install failed; stop.' }
```

The service definition must target the new direct managed endpoint and `ghhf_live`, with `sslmode=verify-full`. `PGSERVICEFILE` and `PGPASSFILE`, if used, belong in private owner-controlled files, never in source control or a Vercel upload. No connection URL or password is supplied here.

Do not run the old bootstrap, historical migration runner, activation utilities, E2E/repair migrations or seed scripts. Do not use historical administrator identities.

After explicit credential approval, set/reset the existing SQL-created `app_role` credential through the approved provider procedure and enable its LOGIN attribute. Do not create it anew through a console path that grants platform-administrator membership. Reverify role attributes and memberships afterward.

## Managed Redis decision

Do not provision Redis for today's enabled HTTP scope. The current code uses Redis for scheduler locking and the old combined health check; the Vercel adapter starts neither scheduler nor Redis connection and reports Redis as deferred.

If separately required later, **Upstash Redis** supports TLS Redis clients, including `ioredis`, and an HTTP SDK suited to serverless requests. Existing TCP code needs `REDIS_URL`; an HTTP implementation would need different code and REST variables. It is not configured merely by setting unused variables. [Upstash client compatibility](https://upstash.com/docs/redis/howto/connect-client)

The existing application login limiter remains per-instance. Before exposing login endpoints broadly, configure an approved Vercel edge/WAF rate limit or separately qualify shared Redis-backed limiting. No new shared limiter is claimed. Preserve small protected test scope until that is accepted.

## Environment-variable checklist — names only

| Project/scope | Names | Handling |
|---|---|---|
| Website | `GHHF_PUBLIC_API_ORIGIN`, `GHHF_DASHBOARD_ORIGIN` | Exact approved HTTPS origins; server-side settings |
| Dashboard | `VITE_GHHF_API_ORIGIN` | Public build-time API origin; rebuild when changed |
| Dashboard optional presentation | `VITE_CAMPAIGN_POPUP_INTERVAL_SECONDS` | Existing optional presentation setting |
| API | `DATABASE_URL`, `JWT_SECRET` | Sensitive server-only values; never copy old environment files |
| API | `EXPECTED_DATABASE`, `EXPECTED_RUNTIME_ROLE`, `CLIENT_ORIGINS`, `CLIENT_ORIGIN`, `GHHF_PUBLIC_WEBSITE_ENABLED`, `QA_BROADCAST_SIMULATION` | Fresh database identity, exact CORS origins, public routing and non-simulation policy |
| Platform | `VERCEL`, `VERCEL_ENV`, `NODE_ENV` | Platform-managed; do not spoof production runtime flags |
| Larger uploads, if approved | `VERCEL_SUPPORT_LARGE_REQUEST_BODY` | Required on both relevant projects if enabling the provider's larger-request feature |
| Local read-only verification | `GHHF_CHECK_DATABASE_URL`, `GHHF_EXPECTED_MANAGED_HOST` | Explicit new managed runtime connection only; do not load old `.env` |
| Approved first-admin ceremony only | `GHHF_OWNER_DATABASE_URL` | Temporary direct provisioning connection, entered privately and cleared afterward |
| Local provisioning clients only | `PGSERVICEFILE`, `PGPASSFILE` | Paths to private owner-managed libpq configuration |
| Deferred; do not set today | `REDIS_URL`, `BROADCAST_WORKER_DATABASE_URL`, `EXPECTED_BROADCAST_WORKER_ROLE`, `POSTGRES_CONTAINER`, `ADMIN_EMAIL`, `ADMIN_INITIAL_PASSWORD` | Not part of today's Vercel deployment path |

Use `EXPECTED_DATABASE` for `ghhf_live` and `EXPECTED_RUNTIME_ROLE` for `app_role`. Keep public website routing explicitly enabled only in the approved environment and simulation disabled. Financial database flags remain disabled; no environment value unlocks them.

Set `CLIENT_ORIGINS` to the explicit website/dashboard origin allowlist. Keep `CLIENT_ORIGIN` as the primary dashboard origin for legacy link consumers. No wildcards or preview-hostname regexes. A legacy agent referral `/register` destination still requires workflow acceptance; it is not fixed by CORS.

Use Vercel's protected/sensitive configuration interface and scope values separately to Preview and Production. Do not paste values into chat, command history, screenshots or a tracked file. No `VITE_` or `NEXT_PUBLIC_` name may contain a database URL, signing key, provider token or owner credential.

## Routing, CORS and authentication acceptance

- Dashboard role routes are hash routes: `/#/agent/login`, `/#/sub-agent/login`, `/#/employee/login`, `/#/member/login`, `/#/sub-admin/login`; ADMIN starts at `/` or `/#/admin/overview`. No SPA rewrite is required for these fragments.
- Website portal links now use `GHHF_DASHBOARD_ORIGIN`; CMS/media and registration forwarding use the server-only API origin. Production origin guards reject HTTP, credentials, paths, queries and fragments.
- Preserve API paths exactly as `/api/...`. Do not introduce a second `/api` prefix or redirect POST requests through HTML pages.
- API CORS accepts only exact configured origins, handles allowed preflights and rejects unapproved origins before database access. Bearer authorization remains the authentication mechanism; cookies are not used as a new workaround.
- JWT algorithm/issuer verification, database sessions, permissions and business route implementations remain intact. Agent/Sub-Agent logout now requests server-side revocation as other portals do.
- API import performs no managed database query on Vercel. Each request must pass fresh-database identity and locked-finance checks; a missing schema, unavailable connection, elevated login or unlocked finance returns 503, not a healthy placeholder.
- One trusted proxy hop is configured for the Vercel adapter. Verify real hosted client IP/rate-limit behavior; local mocks do not certify the provider's forwarding chain.
- Cross-project Vercel access protection can block fetches before Express/CORS. Protect the dashboard preview; keep API routes reachable under their application authentication and approved WAF policy, or explicitly qualify a provider protection mechanism that works for browser fetches. Never ship a protection-bypass secret in frontend JavaScript.
- The public website can render while backend content is unavailable. HTTP 200 on its homepage does not prove CMS, registration or login integration.

## Uploads and downloads

The application accepts files up to five megabytes in several flows, with base64 conversion on registration forwarding. Vercel's default request cap is 4.5 MB; valid application uploads can exceed it before Express receives them. The platform currently offers an eligible larger-request option with Fluid compute and Performance memory. Check [current Vercel limits](https://vercel.com/docs/functions/limitations) before approving plan changes.

For the five-megabyte registration path, qualify the option on **both website and API** projects. Express retains its existing eight-megabyte JSON cap and file-signature checks. Do not lower application limits silently or treat a small successful upload as maximum-size acceptance.

Default-limit previews can test small, owner-approved documents without claiming full upload readiness. Larger attachments remain blocked until the relevant plan/setting or a separately qualified direct-upload design is approved. Non-streamed function responses also have limits; downloading an existing large stored PDF/image needs a hosted size test. Website media proxies already stream their upstream bodies.

## Deferred capabilities

| Capability | Today's behavior |
|---|---|
| Donation/broadcast scheduler | No timer or startup cycle on Vercel |
| Standalone broadcast worker | Not deployed; no cron/schedule created |
| Registration identity-card retry loop | Not started |
| Fire-and-forget automatic card generation | Not attempted on Vercel; no claim of durable job processing |
| Browser/PDF card generation and preview | Explicit deferred response before generation; local renderer retained unchanged in a separate module |
| Filesystem/Docker backup creation and download | Explicit deferred response; no persistent filesystem or Docker assumption |
| Stored documents/HTML document views | Existing routes remain, subject to size and authenticated acceptance |
| Financial Activation and live payments | Locked; no calculation/posting policy changes |

Users must not interpret a deferred document as successfully issued. Scheduled campaign changes and reminders must not be advertised as automatic today. No optional worker replacement is added during this deadline.

## Deployment order and approval checkpoints

1. Review the changed source, project settings and managed schema candidate. All required assets/config files must be included in the approved release; they are currently uncommitted.
2. Obtain explicit approval to create the new managed project/database and any provider-generated infrastructure credentials. Provision no historical import.
3. Obtain separate approval to execute the managed schema candidate. Install using the direct provider connection and verify empty business tables and locked finance.
4. Approve and configure the restricted runtime credential and signing key privately; no credentials were generated by this task.
5. Run the read-only connection probe against both the intended endpoint and identity. With its named variables set privately:

```powershell
node deployment/vercel-today-20261223/check-managed-connectivity.mjs
```

It reads only inside a read-only transaction and checks the Node TLS socket, database/role identity, new installation marker and finance locks. Missing configuration reports NOT_CONFIGURED without connecting. This probe does not test authentication.

6. Obtain explicit approval for the API Vercel project/test deployment. Apply the API settings and verify actual `/api/health`, 401/403 responses, CORS preflight and deferred capabilities. Do not continue on 503.
7. Obtain explicit approval for the website/dashboard test deployments. Set their actual API/dashboard origins and API CORS allowlist, then deploy using the three root settings. Linking a project can create resources, so it is also approval-gated. A new project's first deployment can be assigned to the Production environment; verify environment targeting and protection in advance rather than assuming absence of a production flag makes it a preview. No CLI link, deploy, Git push or production promotion was run here.
8. Obtain separate approval to create the first application administrator. The prepared `owner-first-admin.ps1` prompts for a direct managed URL and owner-chosen name/email/password. It has no defaults, refuses populated users, checks finance locks and performs one atomic owner ceremony. It is never invoked by builds or startup. Do not use old accounts or seed scripts.
9. Have the owner approve/create any additional new role accounts needed for acceptance. Test each role against its intended routes and forbidden cross-role operations; test refresh, expiry, logout revocation, permitted reads, registrations, uploads and deferred-state messages. Financial Activation stays locked.
10. Claim readiness only after real database connectivity and authenticated acceptance are recorded. Otherwise publish a precise blocker list; rendering-only previews remain rendering-only previews.

## Exact five-hour allocation

| Elapsed time | Priority | Gate/output |
|---|---|---|
| 00:00–00:20 | Freeze Vercel-only scope and provider requirements | Three roots; explicit approval categories; deferrals |
| 00:20–01:20 | API/origin/asset adapters and managed schema candidate | Reviewable changes; business modules preserved |
| 01:20–02:00 | Clean production builds and safe route/security checks | Build and mock-test evidence; not authenticated acceptance |
| 02:00–03:00 | Owner-approved provider setup, schema, restricted connection | Approval required; stop at read-only verification on failure |
| 03:00–04:00 | Owner-approved API, dashboard and website previews | Hosted health/CORS/origin/upload checks |
| 04:00–05:00 | Owner-approved administrator/role acceptance and decision | Real authenticated results or honest NO-GO |

If approval or credentials are unavailable, continue documentation and offline checks, but do not spend the remaining window building deferred workers or bypassing gates. A five-hour deadline does not establish readiness.

## Evidence and remaining blockers

Today's clean production builds use fresh temporary source copies and `npm ci` with lifecycle scripts disabled. Website webpack and dashboard TypeScript/Vite builds pass; API syntax/asset checks pass. Existing dashboard large-chunk and ineffective-import warnings remain. Safe tests and mocked HTTP checks are recorded separately. They create no user or authentication token and do not connect to a real database.

Outstanding: provider provisioning approval, managed install execution, real TLS/role/grant verification, signing/runtime credential approval, hosted project/build acceptance, correct protection/WAF configuration, maximum-size uploads/downloads, first admin/new-role approval and six-role authenticated workflows. **Platform readiness: NOT VERIFIED.**
