# Working rules

Read [AGENTS.md](AGENTS.md) and [Tempo Rhythm's hard rules](docs/HARD_RULES.md) for product-specific policy and the required checks.

- Before editing, record the ticket scope and assign one writer per shared system or file set. Keep edits within that scope and transfer ownership explicitly before a different writer starts.
- Back up existing files before editing. Verify the backup is readable and keep it out of commits.
- Preserve retired files in `_to_delete/`, retaining their relative paths. Use a unique destination if the path is taken.
- Refer to secrets by variable name only. Record verified availability as `SET` or `UNSET`. Mark unresolved facts `UNKNOWN` and say what evidence is needed.
