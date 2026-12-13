"""The period the scripts measure.

Every script takes `--since` and `--until` as UTC dates, for example
`--since 2026-10-26 --until 2026-11-02` for one week. The end date is exclusive.
Without them the scripts measure the first audit's two weeks, 12 to 26 October.
Events outside the period are ignored, so a session that ran across the start
only counts with the part inside it.
"""
import argparse
import json
import datetime as dt
import glob
import os

ROOT = os.path.expanduser("~/.claude/projects")
FIRST_AUDIT_SINCE = "2026-10-12"
FIRST_AUDIT_UNTIL = "2026-10-26"
# This audit's own session times the commit hook and the checks every week.
# Those runs are measurements, not work, so the scripts leave the session out.
AUDIT_SESSION_DIR = "-home-jim-dev-repos-cn-return-bot--sandbox-claude-implementation-speed"


def parse_window(argv):
    """Return (since, until, remaining arguments), with since and until as Unix timestamps."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--since", default=FIRST_AUDIT_SINCE)
    parser.add_argument("--until", default=FIRST_AUDIT_UNTIL)
    args, rest = parser.parse_known_args(argv)
    return to_timestamp(args.since), to_timestamp(args.until), rest


def to_timestamp(date):
    return dt.datetime.fromisoformat(date).replace(tzinfo=dt.timezone.utc).timestamp()


def transcripts(dir_prefix, since):
    """Main-thread transcripts of the repos whose session folders start with dir_prefix, written to after since.

    Transcripts of `claude -p` runs are left out. An experiment that runs Claude as a
    judge starts one such run per item, and their time is the experiment's work, not
    development."""
    return [f for f in glob.glob(f"{ROOT}/-home-jim-dev-repos-{dir_prefix}*/*.jsonl")
            if os.path.getmtime(f) >= since and os.path.basename(os.path.dirname(f)) != AUDIT_SESSION_DIR
            and not is_print_mode_run(f)]


def is_print_mode_run(path):
    """True when the transcript comes from `claude -p`, which Claude Code records as the entrypoint sdk-cli."""
    with open(path) as f:
        for line in f:
            if '"entrypoint":' in line:
                return '"entrypoint":"sdk-cli"' in line
    return False


def background_subagent_transcripts(dir_prefix, since):
    """Transcripts of the subagents that main sessions started in the background.

    A main session does not wait for such a subagent, so its time never shows up in the
    main transcript. Foreground subagents are left out, because the main session's wait
    for them is already counted there."""
    files = []
    for f in glob.glob(f"{ROOT}/-home-jim-dev-repos-{dir_prefix}*/*/subagents/agent-*.jsonl"):
        if os.path.getmtime(f) < since or f.split("/")[-4] == AUDIT_SESSION_DIR:
            continue
        try:
            meta = json.load(open(f[:-len(".jsonl")] + ".meta.json"))
        except (OSError, json.JSONDecodeError):
            continue
        if meta.get("requestShape") == "background":
            files.append(f)
    return files


def in_window(record, since, until):
    """Whether a transcript line was written inside the period."""
    stamp = record.get("timestamp")
    return bool(stamp) and since <= dt.datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() < until
