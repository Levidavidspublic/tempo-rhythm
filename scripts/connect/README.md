# Local connection proof

Run from the repo root after the frozen install on Bun 1.3.9. Only synthetic data is used.
The script starts loopback servers, creates two test identities, applies all migrations as project_admin
on an in-memory PostgreSQL engine, and calls the real InsForge SDK against a test RPC gateway.
The official MCP client runs all 11 tools over Streamable HTTP. A local Executor fixture checks PKCE
and provides a synthetic Nowledge catalog. No external accounts or environment files are needed.

```sh
npm install --prefix scripts/connect --ignore-scripts --no-save --no-audit @electric-sql/pglite@0.6.3 @modelcontextprotocol/sdk@1.32.3 fflate@0.8.4
nice -n 10 bun scripts/connect/proof.ts --browser
```

The optional browser pass uses the signed-in Flow workspace with synthetic planner rows and a fake
consent redirect. It needs Chromium and a writable browser profile directory. Add the optional
`--evidence` flag to capture synthetic screens under test-results. Token display is never captured.
Omit `--browser` to run the transport and database checks alone. The tests do not verify hosted
InsForge routing, a real user session, the hosted consent screen, or the user's live tool names.

The phone check runs at 390 × 850. It reads connection status through the authenticated
`flow_connection_status` RPC on the disposable database, including after disconnect.
It imports a sample from Integrations, checks the Settings shortcut, reads a sourced
memory, checks the agent card and reopens the task to verify the result. It also checks
for horizontal overflow. Screenshot names start with `connect-` and contain test data only.
