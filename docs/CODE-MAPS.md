# Code maps

Three tools give agents a map of this codebase, so they can look things up instead of reading every file.
Each map is regenerated **by hand**, with one command. No scheduled or automatic workflow is added for them.
(The existing `.github/workflows/graphify.yml` is separate and unchanged: it uploads a code-only `graph.json` as an Actions artifact.)

| Tool | What it gives agents | Where it lives |
|---|---|---|
| Graphify ([Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify), PyPI `graphifyy`) | A queryable knowledge graph of the code (`graphify query`, `callers`, `path`, `explain`) | Skill: `.claude/skills/graphify/` and `.agents/skills/graphify/`. Committed snapshot: `GRAPH_REPORT.md` and `graph.html` in `docs/graph/`. Working copy: `graphify-out/` (gitignored) |
| Floorplan ([haydenschmitty/floorplan](https://github.com/haydenschmitty/floorplan), MIT) | A plain-English, clickable map of the app's parts, endpoints, screens and a health check | Plugin: declared in `.claude/settings.json` (project scope). Committed map: `floorplan/architecture.json`, `floorplan/graph.json`, `floorplan/index.html` |
| flow-diagram (skill) | On demand, a clickable HTML diagram of one real data flow, traced from the source | `.agents/skills/flow-diagram/` and `.claude/skills/flow-diagram/` |

## Regenerate

Run these from the repo root. None of them call a paid API.

**Graphify** (one-time setup: `uv tool install graphifyy`). Local AST only, no LLM, no API key:

```bash
graphify extract . --code-only && graphify cluster-only . --no-label && cp graphify-out/GRAPH_REPORT.md graphify-out/graph.html docs/graph/
```

`graph.json` is not committed here (about 15 MB). Get it from `graphify-out/` after the command, or download the workflow artifact. Keep `--no-label`: without it, Graphify tries to name communities with an LLM (it falls back to `claude -p` when no API key is set).
For quick lookups between snapshots, `graphify update .` refreshes `graphify-out/graph.json` only.

**Floorplan.** Install the plugin once (Claude Code offers it from the project settings, or run `claude plugin install floorplan@floorplan`; Codex: `codex plugin marketplace add haydenschmitty/floorplan`, then `codex plugin add floorplan@floorplan`). Then, in a Claude Code or Codex session in this repo, say:

```
Update the floorplan
```

It re-reads only what changed and fills in the plain-English descriptions of each file. To keep the committed copy current, commit the three map files: `git add -f floorplan/architecture.json floorplan/graph.json floorplan/index.html`. (Floorplan keeps its folder out of git by default, through `floorplan/.gitignore`, so `-f` is needed. Its build prints a note that git tracks these files. That is expected here.)
The snapshot committed on 2026-12-16 was built without an agent session (Floorplan's unattended mode): the parts, flows and tour are written, but per-file descriptions are still empty. The first "Update the floorplan" fills them in.

**flow-diagram.** Nothing to regenerate. Ask an agent, for example "use the flow-diagram skill to trace what happens when someone signs in". It writes `.diagrams/flow-<name>.html`.

## Notes

- Graphify's `graphify install --project` also added a short `## graphify` section to `CLAUDE.md`, `.claude/CLAUDE.md`, and three advisory hooks in `.claude/settings.json` (`graphify hook-guard`). The hooks only nudge agents to use the graph, and they exit quietly when there is no graph. If `graphify` isn't installed, the hook reports "command not found" and blocks nothing.
- Snapshot version: graphifyy 0.9.130. The Actions workflow still pins 0.9.74.
