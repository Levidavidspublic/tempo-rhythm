# Code graph

> **Snapshot 2026-12-16:** `GRAPH_REPORT.md` and `graph.html` here were rebuilt with graphifyy 0.9.130 (code only, local AST, no LLM). `graph.json` is still not committed (about 15 MB). How to regenerate each code map: [`docs/CODE-MAPS.md`](../CODE-MAPS.md).

The Graphify graph is the Actions artifact `graphify-graph`, produced by `.github/workflows/graphify.yml` on every push to `integration` (graphifyy 0.9.74, local tree-sitter AST, no API key).

The job is pause-gated: a push run skips while `FACTORY_PAUSED_ALL` or `FACTORY_PAUSED` is `true`. While paused, a person can still run it with `force=true` (Actions → Graphify → Run workflow).

`graph.json` is not committed. It is about 7 MB and changes on almost every push.

Download the latest artifact:

```
gh run download -R Levidavidspublic/tempo-rhythm -n graphify-graph -D graphify-out
```

Rebuild locally:

```
uv tool install graphifyy==0.9.74 && graphify update . --no-cluster
```

An older committed snapshot is `docs/graphs/tempo-rhythm.json`.

The ticket writer and the lanes build `graphify-out/graph.json` themselves (AGENTS.md).
