# Fresh production database

The current fresh-install candidate is `../deployment/vercel-today-20261223/managed/install.psql` and its adjacent SQL files. Consult the deployment RUNBOOK before any execution. No build or deployment command should run migrations automatically.

Historical local `migrations`, `qa_tests` and `seeds` directories are excluded from the next production tree. They contain machine-specific guards, historical identifiers, manual activation operations and test scripts, and must not be replayed into the fresh database. Keep existing local databases and recovery dumps private and untouched. No historical business records or user accounts are imported. Financial Activation remains locked. The SQL candidate still requires owner-approved execution and verification against the selected managed provider.
