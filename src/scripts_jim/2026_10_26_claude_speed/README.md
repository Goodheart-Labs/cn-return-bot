# Where Claude Code's time goes (GOO-502)

Findings page: https://claude.ai/artifact/K15EBkjgdKRGtFBFhqXbi9

These scripts read the Claude Code session transcripts in `~/.claude/projects` on the devbox and split each session's busy time into model time and tool time. The transcripts themselves stay on the devbox.

Every script except `analyze.py` and `timeit.py` takes `--since` and `--until` as UTC dates (the end is exclusive), for example `--since 2026-10-26 --until 2026-11-02` for one week. Without them they measure the first audit's period, 12 to 26 October. `window.py` holds that shared logic. It also leaves out this audit's own session, whose weekly hook timings are measurements rather than work. It leaves out `claude -p` runs too, which Claude Code marks with the entrypoint `sdk-cli`: an experiment that uses Claude as a judge starts one such run per item, and from 6 December one experiment started about 300 of them inside a cn-return-bot worktree. The weekly standing job (GOO-609) runs them every Sunday. Claude Code deletes transcripts older than 30 days by default, so a period can only be measured again within 30 days of its end.

- `analyze2.py <dir-prefix>...` gives the busy-time split per repo, for example `python3 analyze2.py cn-return-bot ai-browser-blocker`. It is the main script. Under each repo it also prints the busy time of the subagents that main sessions started in the background, because a main session never waits for those and their work would otherwise be missing.
- `analyze.py` holds the shell command categories that `analyze2.py` imports. Run on its own, it prints per-category call counts, means and the slowest calls.
- `latency.py` relates reply time to context size and output tokens.
- `output.py` splits output tokens into tool calls, edits and final replies.
- `commits.py` looks at how commits fail and what Claude does next.
- `ghcmds.py` times the gh, git fetch, ssh and sleep commands.
- `edits.py <dir-prefix>...` relates each session's model time to the lines and files Claude edited.
- `check_cadence.py <dir-prefix>...` shows how often Claude runs checks relative to its edits and commits.
- `timeit.py check_timings.txt` times each step of the commit hook one after another. Replace `$SCRATCH` with a writable folder first.
