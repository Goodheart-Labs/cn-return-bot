"""Run the note judge on rated notes of the split (GOO-912).

The judge is one Claude Code run per note (`claude -p`, Opus at high effort,
every tool) with a prompt file as its instructions, judge_prompt.md unless
--prompt names another. It reads the post and the note with its links, and
decides: submit the note, rewrite it (and gives the new note), or submit
nothing. It never sees the raters' verdict. With --full-input it reads
everything our Claude Code note writer reads about the post, from
build_judge_inputs.ts, instead of only the post's text and the image
descriptions the pipeline had.

Each answer lands in data/judge/<run>/<note id>.json. A note that already has
an answer is skipped, so an interrupted run continues where it stopped.

  uv run src/scripts_jim/2026_12_07_note_quality_filter/run_judge.py --run v1 --split train --label not_helpful
  uv run src/scripts_jim/2026_12_07_note_quality_filter/run_judge.py --run v1 --split train --label helpful --sample 100
  uv run src/scripts_jim/2026_12_07_note_quality_filter/run_judge.py --run v2 --prompt src/scripts_jim/2026_12_07_note_quality_filter/data/judge_prompt_v2.md --full-input --split val
"""

import argparse
import csv
import json
import random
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
DEFAULT_PROMPT = HERE / "judge_prompt.md"
FULL_INPUTS = HERE / "data" / "judge_inputs"
PARALLEL_JUDGES = 20
SAMPLE_SEED = 912
JUDGE_MAX_SECONDS = 30 * 60
DECISIONS = ["submit", "rewrite", "no_note"]
SCHEMA = {
    "type": "object",
    "properties": {
        "decision": {"type": "string", "enum": DECISIONS},
        "reason": {"type": "string"},
        "note": {"type": "string", "description": "The new note, only for rewrite"},
    },
    "required": ["decision", "reason"],
}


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


def judge(note_id: str, text: str, run_dir: Path, settings: str) -> dict:
    prompt = run_dir / "prompt.md"
    work_dir = run_dir / "work" / note_id
    work_dir.mkdir(parents=True, exist_ok=True)
    (work_dir / "input.md").write_text(text)
    started = time.time()
    completed = subprocess.run(
        ["claude", "-p", "--output-format", "json", "--model", "opus", "--effort", "high",
         "--append-system-prompt-file", str(prompt), "--json-schema", json.dumps(SCHEMA),
         "--settings", settings, "--permission-mode", "bypassPermissions"],
        input=text, cwd=work_dir, capture_output=True, text=True, timeout=JUDGE_MAX_SECONDS,
    )
    output = json.loads(completed.stdout)
    if output.get("is_error") or not output.get("structured_output"):
        raise RuntimeError(f"The judge of {note_id} failed: {output.get('result')} {completed.stderr[-500:]}")
    return {**output["structured_output"], "costUsd": output["total_cost_usd"], "seconds": round(time.time() - started), "sessionId": output["session_id"]}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", required=True, help="Name of the run, for example the prompt version")
    parser.add_argument("--split", choices=["train", "val", "test"], action="append", required=True)
    parser.add_argument("--label", choices=["helpful", "not_helpful"], action="append")
    parser.add_argument("--prompt", type=Path, default=DEFAULT_PROMPT, help="The judge's instructions")
    parser.add_argument("--full-input", action="store_true", help="Give the judge everything the note writer read")
    parser.add_argument("--sample", type=int, help="Judge only this many of the notes, always the same random ones")
    args = parser.parse_args()

    with (HERE / "split.csv").open() as file:
        notes = [row for row in csv.DictReader(file) if row["split"] in args.split and (not args.label or row["label"] in args.label)]
    if args.sample:
        notes = random.Random(SAMPLE_SEED).sample(sorted(notes, key=lambda row: row["note_id"]), args.sample)
    run_dir = JUDGE_DIR / args.run
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "prompt.md").write_text(args.prompt.read_text())
    todo = [row["note_id"] for row in notes if not (run_dir / f"{row['note_id']}.json").exists()]
    print(f"{len(notes)} notes, {len(todo)} still to judge")
    if todo:
        inputs = (
            {note_id: (FULL_INPUTS / f"{note_id}.md").read_text() for note_id in todo}
            if args.full_input else fetch_inputs([row for row in notes if row["note_id"] in todo])
        )
        settings = image_guard_settings()

        def judge_and_save(note_id: str) -> None:
            answer = judge(note_id, inputs[note_id], run_dir, settings)
            (run_dir / f"{note_id}.json").write_text(json.dumps(answer, indent=1, ensure_ascii=False))
            print(f"{note_id}: {answer['decision']} ({answer['seconds']} s, ${answer['costUsd']:.2f})", flush=True)

        with ThreadPoolExecutor(PARALLEL_JUDGES) as pool:
            list(pool.map(judge_and_save, todo))

    answers = {row["note_id"]: json.loads((run_dir / f"{row['note_id']}.json").read_text()) for row in notes}
    for label in sorted({row["label"] for row in notes}):
        counts = Counter(answers[row["note_id"]]["decision"] for row in notes if row["label"] == label)
        print(label, {decision: counts[decision] for decision in DECISIONS})
    print(f"cost ${sum(a['costUsd'] for a in answers.values()):.2f}")


if __name__ == "__main__":
    main()
