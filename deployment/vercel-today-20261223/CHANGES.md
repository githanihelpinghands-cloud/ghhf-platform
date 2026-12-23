# Today's review scope

Application roots are the requested `apps/GHHF-WEBSITE`, `apps/web`, and `apps/api`.

- Website: server-side origin validation, configurable API and portal origins, application-local Vercel build settings and upload exclusions. Existing pages and public media/registration forwarding are retained.
- Dashboard: self-contained logo/animation assets, correct favicon, guarded API origin build, Vercel settings and Agent/Sub-Agent server logout revocation.
- API: exported Express app; Vercel-only managed readiness check; exact CORS allowlist; small verified-TLS pool; no Redis initialization, listener or business scheduler on Vercel; explicit browser/PDF/backup deferrals.
- Legacy browser renderer: retained byte-for-byte as `identityCardRenderer.browser.js`, lazily loaded only outside Vercel. Existing metadata revision is preserved.
- Finance, withdrawal, donation, incentive and employee business modules: compared with the prior preserved candidate and unchanged by today's work. Existing earlier uncommitted edits are retained.
- All three package engines: Node 24.x metadata only; dependency versions unchanged.
- Managed schema: new Neon-specific candidate derived solely from previously extracted schema definitions. All 128 baseline function bodies are preserved; current reader tail retained. No backup file was read or changed today.
- Current strategy: `deployment/DEPLOYMENT-TASK.md`; old hosting package is superseded for today and was not used to provision or configure a host.

No provider creation, credential generation, application account creation, schema execution, Git staging/commit/push or deployment took place. No readiness claim is made for a hosted platform or authenticated workflow.
