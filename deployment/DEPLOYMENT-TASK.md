# Current GHHF deployment task — Vercel only, 23 December 2026

This is the current strategy. It supersedes the earlier fresh-database hosting plan for today's work. Previously prepared hosting files are archival and must not be used today.

Owner restrictions: no provider provisioning, credential generation, migrations, accounts, commits, pushes or deployments without separate explicit approval. Old databases and recovery dumps remain untouched. Financial Activation remains locked. No historical business records or users are imported.

| Phase | Today's deliverable | Current gate |
|---|---|---|
| 1 | Freeze Vercel-only scope and five-hour priorities | Prepared; no persistent hosts in today's plan |
| 2 | Select managed PostgreSQL | Neon PostgreSQL 16 candidate selected; project creation and billing NOT approved/executed |
| 3 | Adapt fresh schema to managed privileges | Managed schema-only candidate parsed; original 128 function bodies preserved; provider execution pending |
| 4 | Prepare restricted database connection and secure configuration | Verified-TLS small pool and read-only connectivity probe prepared; actual connectivity NOT CONFIGURED |
| 5 | Adapt API to request-based execution | Exported Express app; no listener, Redis connection, scheduler or browser worker on Vercel; unsupported operations deferred |
| 6 | Prepare public Next.js website | Actual apps/GHHF-WEBSITE root; portable server-side HTTPS origins and Vercel build settings |
| 7 | Prepare six-role dashboard | Actual apps/web root; self-contained assets, hash routes, API origin guard and logout revocation |
| 8 | Prepare Vercel project and upload/security settings | Actual apps/api root included; CORS, authentication and upload constraints documented; hosted settings pending |
| 9 | Clean builds and safe checks | Production clean builds and safe adapter checks recorded in today's evidence |
| 10 | Approval checkpoint | Separate approval needed for provider resources/credentials, schema execution, first admin, hosted previews and any Git operations |
| 11 | Approved test deployment and acceptance | NOT EXECUTED; verify database connectivity and six authenticated roles before readiness claim |
| 12 | Five-hour release decision | NO-GO for readiness until live acceptance passes; defer workers, backup jobs and browser/PDF generation |

The detailed runbook is [vercel-today-20261223/RUNBOOK.md](vercel-today-20261223/RUNBOOK.md). No historical backup, original environment file, or old user is needed for today's path.
