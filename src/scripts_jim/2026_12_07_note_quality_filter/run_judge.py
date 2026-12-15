"""Run the note judge on rated notes of the split (GOO-912).

The judge is one Claude Code run per note (`claude -p` at high effort, every
tool, on Opus unless --model names another model) with a prompt file as its instructions, judge_prompt.md unless
--prompt names another. It reads the post and the note with its links, and
decides: submit the note, rewrite it (and gives the new note), or submit
nothing. It never sees the raters' verdict. With --full-input it reads
everything our Claude Code note writer reads about the post, from
build_judge_inputs.ts, instead of only the post's text and the image
descriptions the pipeline had.

Each answer lands in data/judge/<run>/<note id>.json, and with --samples N the
further samples in <note id>.<k>.json. An answer that already exists is
skipped, so an interrupted run continues where it stopped. A run keeps the
prompt and model it started with and refuses others. A run without a
model.txt ran on Opus: every run before GOO-974 did. A note whose post is one of the
prompt's few-shot examples is never judged.

Every judge runs on the account in JUDGE_ACCOUNT and in a
working folder outside the repository, so it reads none of the repository's
CLAUDE.md files. Until 2026-12-10 the judges ran inside data/judge/<run>/work/,
and so read the repository's CLAUDE.md.

--notes names a file with one note id per line, all of them training or
validation notes.

  uv run src/scripts_jim/2026_12_07_note_quality_filter/run_judge.py --run v1 --split train --label not_helpful
  uv run src/scripts_jim/2026_12_07_note_quality_filter/run_judge.py --run v1 --split train --label helpful --sample 100
  uv run src/scripts_jim/2026_12_07_note_quality_filter/run_judge.py --run v2 --prompt src/scripts_jim/2026_12_07_note_quality_filter/data/judge_prompt_v2.md --full-input --split val
  uv run src/scripts_jim/2026_12_07_note_quality_filter/run_judge.py --run v8-fable --model claude-fable-5-2 --prompt src/scripts_jim/2026_12_07_note_quality_filter/data/judge_prompt_v6.md --full-input --no-tools --split val --samples 2
"""

import argparse
import csv
import json
import os
import random
import re
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "2026_11_20_tweet_note_prefilter"))
from prod_sql import query  # noqa: E402

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
JUDGE_DIR = HERE / "data" / "judge"
WORK_DIR = Path.home() / "dev/data/goo-912/judge_work"
# The Claude Code account the judges run on: "main" is Jim's own account,
# "cn-notewriter" the notewriter account (devbox bin/claude-account).
JUDGE_ACCOUNT = "main"
ALLOWED_NOTE_LIST_SPLITS = {"train", "val"}
DEFAULT_PROMPT = HERE / "judge_prompt.md"
# The model of every run before GOO-974, which named it by Claude Code's alias.
DEFAULT_MODEL = "opus"
FULL_INPUTS = HERE / "data" / "judge_inputs"
PARALLEL_JUDGES = 15
SAMPLE_SEED = 912
JUDGE_MAX_SECONDS = 30 * 60
DECISIONS = ["submit", "rewrite", "no_note"]
SCHEMA = {
    "type": "object",
    "properties": {
        "decision": {"type": "string", "enum": DECISIONS},
        "reason": {"type": "string"},
        "note": {"type": "string", "description": "The new note, only for rewrite"},
        "p_helpful": {"type": "number", "minimum": 0, "maximum": 1, "description": "Only when the instructions ask for it"},
    },
    "required": ["decision", "reason"],
}


def claude_env() -> dict[str, str]:
    """The environment of every Claude this investigation starts, on JUDGE_ACCOUNT.
    The devbox's `claude` launcher picks the config folder from CLAUDE_ACCOUNT and
    overrides CLAUDE_CONFIG_DIR, so the account has to be named there (devbox
    bin/claude-account). A Claude started from a Claude session inherits that
    session's CLAUDE_ACCOUNT, which is why CLAUDE_CONFIG_DIR alone ran the judges
    of 2026-12-10 morning on Jim's main account."""
    return {**os.environ, "CLAUDE_ACCOUNT": JUDGE_ACCOUNT}


def answer_path(run_dir: Path, note_id: str, sample: int) -> Path:
    return run_dir / (f"{note_id}.json" if sample == 1 else f"{note_id}.{sample}.json")


def image_guard_settings() -> str:
    """The note writer's hook that refuses every Read of an image or PDF, as a
    settings JSON for `claude --settings` (src/claude-notes/imageGuard.ts)."""
    script = 'import { withImageGuard } from "./src/claude-notes/imageGuard"; console.log(JSON.stringify(withImageGuard({})))'
    return subprocess.run(["bun", "-e", script], cwd=REPO, capture_output=True, text=True, check=True).stdout.strip()


MEDIA_KINDS = {"image": "Image", "video": "Video"}


def media_descriptions(media_log: dict | None, part: str) -> list[str]:
    """The descriptions another model wrote of the post's images and videos
    for our writer, from the run's logs.media, as the writer read them. A run
    whose writer got no descriptions, such as most Claude Code runs, has none."""
    blocks = []
    for kind, label in MEDIA_KINDS.items():
        for described in ((media_log or {}).get(part, {}).get(kind) or {}).values():
            output = described.get("output") or described.get("haiku", {}).get("output") or {}
            if output.get("description"):
                text = f"### {label}\n\n{output['description']}"
                blocks.append(text + (f"\n\nText in it: {output['ocrText']}" if output.get("ocrText") else ""))
    return blocks


def fetch_inputs(notes: list[dict]) -> dict[str, str]:
    """What the judge reads about each note: the post as our writer saw it,
    with the descriptions of its images where the writer had them, and the
    note with its links."""
    id_list = ", ".join(f"'{note['note_id']}'" for note in notes)
    run_of = {note["note_id"]: note["run_id"] for note in notes}
    rows = query(f"""
        select n.note_id, n.note_text, t.tweet_id, t.text, t.author_handle, t.author_name, t.posted_at,
               t.referenced_tweet_data ->> 'text' as quoted, jsonb_array_length(coalesce(t.media, '[]'::jsonb)) as media_count
          from notes n left join tweets t on t.tweet_id = n.tweet_id
         where n.note_id in ({id_list})""")
    run_list = ", ".join(f"'{run}'" for run in run_of.values())
    media_logs = {row["id"]: row["media"] for row in query(f"select id, logs -> 'media' as media from pipeline_runs where id in ({run_list})")}
    inputs = {}
    for row in rows:
        author = " ".join(part for part in [row["author_name"], row["author_handle"] and f"(@{row['author_handle']})"] if part) or "an unknown account"
        media_log = media_logs.get(run_of[row["note_id"]])
        lines = [f"# The post\n\nBy {author}, posted {row['posted_at']}: https://x.com/i/status/{row['tweet_id']}\n\n{row['text']}"]
        lines += media_descriptions(media_log, "tweet")
        if row["media_count"]:
            lines.append(f"The post has {row['media_count']} images or videos, which you may not open. Any description above was written by another model and can get a detail wrong.")
        if row["quoted"]:
            lines.append(f"## The post it quotes or replies to\n\n{row['quoted']}")
            lines += media_descriptions(media_log, "quoted")
        lines.append(f"# Our note\n\n{row['note_text']}")
        inputs[row["note_id"]] = "\n\n".join(lines)
    return inputs


def judge(note_id: str, sample: int, text: str, run_dir: Path, claude_options: list[str]) -> dict:
    prompt = run_dir / "prompt.md"
    work_dir = WORK_DIR / run_dir.name / answer_path(run_dir, note_id, sample).stem
    work_dir.mkdir(parents=True, exist_ok=True)
    (work_dir / "input.md").write_text(text)
    started = time.time()
    completed = subprocess.run(
        ["claude", "-p", "--output-format", "json", "--effort", "high",
         "--append-system-prompt-file", str(prompt), "--json-schema", json.dumps(SCHEMA),
         "--permission-mode", "bypassPermissions", *claude_options],
        input=text, cwd=work_dir, env=claude_env(), capture_output=True, text=True, timeout=JUDGE_MAX_SECONDS,
    )
    output = json.loads(completed.stdout)
    if output.get("is_error") or not output.get("structured_output"):
        raise RuntimeError(f"The judge of {note_id} failed: {output.get('result')} {completed.stderr[-500:]}")
    return {**output["structured_output"], "costUsd": output["total_cost_usd"], "seconds": round(time.time() - started), "sessionId": output["session_id"]}


def example_tweets(prompt: str) -> set[str]:
    """The posts of the prompt's few-shot examples, by the tweet links in it."""
    return set(re.findall(r"https://x\.com/i/status/(\d+)", prompt))


def select_notes(args: argparse.Namespace, rows: list[dict]) -> list[dict]:
    if args.notes:
        wanted = set(args.notes.read_text().split())
        notes = [row for row in rows if row["note_id"] in wanted]
        if len(notes) != len(wanted) or any(row["split"] not in ALLOWED_NOTE_LIST_SPLITS for row in notes):
            raise SystemExit(f"{args.notes} must list only training or validation notes of split.csv")
        return notes
    notes = [row for row in rows if row["split"] in args.split and (not args.label or row["label"] in args.label)]
    return random.Random(SAMPLE_SEED).sample(sorted(notes, key=lambda row: row["note_id"]), args.sample) if args.sample else notes


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", required=True, help="Name of the run, for example the prompt version")
    parser.add_argument("--split", choices=["train", "val", "test"], action="append")
    parser.add_argument("--notes", type=Path, help="A file of note ids to judge, in place of --split")
    parser.add_argument("--label", choices=["helpful", "not_helpful"], action="append")
    parser.add_argument("--prompt", type=Path, default=DEFAULT_PROMPT, help="The judge's instructions")
    parser.add_argument("--full-input", action="store_true", help="Give the judge everything the note writer read")
    parser.add_argument("--sample", type=int, help="Judge only this many of the notes, always the same random ones")
    parser.add_argument("--samples", type=int, default=1, help="How many times to judge each note")
    parser.add_argument("--model", default=DEFAULT_MODEL, help="The judge's model, as Claude Code's --model takes it")
    parser.add_argument("--no-tools", action="store_true", help="Judge from the input alone, without searching or opening pages")
    args = parser.parse_args()
    if bool(args.notes) == bool(args.split):
        parser.error("give either --split or --notes")

    with (HERE / "split.csv").open() as file:
        rows = list(csv.DictReader(file))
    prompt = args.prompt.read_text()
    run_dir = JUDGE_DIR / args.run
    run_dir.mkdir(parents=True, exist_ok=True)
    if (run_dir / "prompt.md").exists() and (run_dir / "prompt.md").read_text() != prompt:
        raise SystemExit(f"Run {args.run} was started with another prompt. Pick a new run name.")
    (run_dir / "prompt.md").write_text(prompt)
    model_file = run_dir / "model.txt"
    run_model = model_file.read_text().strip() if model_file.exists() else DEFAULT_MODEL if any(run_dir.glob("*.json")) else args.model
    if run_model != args.model:
        raise SystemExit(f"Run {args.run} judges with {run_model}. Pick a new run name for {args.model}.")
    model_file.write_text(run_model)
    examples = example_tweets(prompt)
    notes = [row for row in select_notes(args, rows) if row["tweet_id"] not in examples]
    # Every note's first sample runs before any second sample. Claude Code
    # caches the prompt for an hour, so a later sample of a note reads the
    # note's input from the cache instead of paying for it again.
    jobs = [(row["note_id"], sample) for sample in range(1, args.samples + 1) for row in notes]
    todo = [(note_id, sample) for note_id, sample in jobs if not answer_path(run_dir, note_id, sample).exists()]
    print(f"{len(notes)} notes, {len(jobs)} judgements, {len(todo)} still to make")
    if todo:
        todo_ids = {note_id for note_id, _ in todo}
        inputs = (
            {note_id: (FULL_INPUTS / f"{note_id}.md").read_text() for note_id in todo_ids}
            if args.full_input else fetch_inputs([row for row in notes if row["note_id"] in todo_ids])
        )
        claude_options = ["--model", args.model, "--settings", image_guard_settings()] + (["--tools", ""] if args.no_tools else [])

        def judge_and_save(job: tuple[str, int]) -> None:
            note_id, sample = job
            answer = judge(note_id, sample, inputs[note_id], run_dir, claude_options)
            answer_path(run_dir, note_id, sample).write_text(json.dumps(answer, indent=1, ensure_ascii=False))
            print(f"{note_id} #{sample}: {answer['decision']} ({answer['seconds']} s, ${answer['costUsd']:.2f})", flush=True)

        with ThreadPoolExecutor(PARALLEL_JUDGES) as pool:
            list(pool.map(judge_and_save, todo))

    answers = [json.loads(answer_path(run_dir, note_id, sample).read_text()) | {"label": label}
               for row in notes for note_id, label in [(row["note_id"], row["label"])] for sample in range(1, args.samples + 1)]
    for label in sorted({answer["label"] for answer in answers}):
        counts = Counter(answer["decision"] for answer in answers if answer["label"] == label)
        print(label, {decision: counts[decision] for decision in DECISIONS})
    print(f"cost ${sum(answer['costUsd'] for answer in answers):.2f}")


if __name__ == "__main__":
    main()
