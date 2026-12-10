"""Explain why the note judge rejected helpful notes (GOO-924).

For every helpful note of the training split that a judge run did not submit
as it was, one Claude Code run (Opus at high effort, every tool) reads the
note's context file from build_contexts.py, the judge's instructions and the
judge's answer, and explains why the judge rejected it (judge_miss_prompt.md).
Each answer lands in ~/dev/data/goo-912/judge_misses/<run>/<note id>.json,
outside the repository, because it retells the post. A note that already has
an answer is skipped.

  uv run src/scripts_jim/2026_12_07_note_quality_filter/explain_judge_misses.py --run v1
"""

import argparse
import csv
import json
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from run_judge import claude_env, image_guard_settings

HERE = Path(__file__).resolve().parent
DATA = Path.home() / "dev/data/goo-912"
PROMPT = HERE / "judge_miss_prompt.md"
PARALLEL_EXPLAINERS = 20
EXPLAINER_MAX_SECONDS = 30 * 60
DECISION_WORDS = {"rewrite": "write a new note in its place", "no_note": "submit nothing"}
SCHEMA = {
    "type": "object",
    "properties": {"summary": {"type": "string"}, "explanation": {"type": "string"}},
    "required": ["summary", "explanation"],
}


def message(note_id: str, judge_run: str) -> str:
    run_dir = HERE / "data" / "judge" / judge_run
    answer = json.loads((run_dir / f"{note_id}.json").read_text())
    new_note = f"\n\nThe note it wrote instead:\n\n{answer['note']}" if answer.get("note") else ""
    return "\n\n".join([
        (DATA / "contexts" / f"{note_id}.md").read_text(),
        f"# The judge's instructions\n\n{(run_dir / 'prompt.md').read_text()}",
        f"# What the judge read\n\n{(run_dir / 'work' / note_id / 'input.md').read_text()}",
        f"# The judge's answer\n\nIt decided to {DECISION_WORDS[answer['decision']]}. Its reason:\n\n{answer['reason']}{new_note}",
    ])


def explain(note_id: str, judge_run: str, out_dir: Path, settings: str) -> dict:
    work_dir = out_dir / "work" / note_id
    work_dir.mkdir(parents=True, exist_ok=True)
    started = time.time()
    completed = subprocess.run(
        ["claude", "-p", "--output-format", "json", "--model", "opus", "--effort", "high",
         "--append-system-prompt-file", str(PROMPT), "--json-schema", json.dumps(SCHEMA),
         "--settings", settings, "--permission-mode", "bypassPermissions"],
        input=message(note_id, judge_run), cwd=work_dir, env=claude_env(), capture_output=True, text=True, timeout=EXPLAINER_MAX_SECONDS,
    )
    output = json.loads(completed.stdout)
    if output.get("is_error") or not output.get("structured_output"):
        raise RuntimeError(f"The explainer of {note_id} failed: {output.get('result')} {completed.stderr[-500:]}")
    return {**output["structured_output"], "costUsd": output["total_cost_usd"], "seconds": round(time.time() - started)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", required=True, help="The judge run whose rejections to explain")
    args = parser.parse_args()
    judge_dir = HERE / "data" / "judge" / args.run
    with (HERE / "split.csv").open() as file:
        helpful = [row["note_id"] for row in csv.DictReader(file) if row["split"] == "train" and row["label"] == "helpful"]
    misses = [
        note_id for note_id in helpful
        if (judge_dir / f"{note_id}.json").exists() and json.loads((judge_dir / f"{note_id}.json").read_text())["decision"] != "submit"
    ]
    out_dir = DATA / "judge_misses" / args.run
    out_dir.mkdir(parents=True, exist_ok=True)
    todo = [note_id for note_id in misses if not (out_dir / f"{note_id}.json").exists()]
    print(f"{len(misses)} helpful notes the judge rejected, {len(todo)} still to explain")
    settings = image_guard_settings()

    def explain_and_save(note_id: str) -> None:
        answer = explain(note_id, args.run, out_dir, settings)
        (out_dir / f"{note_id}.json").write_text(json.dumps(answer, indent=1, ensure_ascii=False))
        print(f"{note_id}: {answer['summary']} ({answer['seconds']} s, ${answer['costUsd']:.2f})", flush=True)

    with ThreadPoolExecutor(PARALLEL_EXPLAINERS) as pool:
        list(pool.map(explain_and_save, todo))
    print(f"cost ${sum(json.loads((out_dir / f'{note_id}.json').read_text())['costUsd'] for note_id in misses):.2f}")


if __name__ == "__main__":
    main()
