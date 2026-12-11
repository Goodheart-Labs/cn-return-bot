"""Asks Haiku, through `claude -p`, one call per note, whether each helpful note
in helpful_notes.json is on a political or divisive topic. Each answer is saved
as results/<note_id>.json, so a rerun only does the notes that have no answer yet."""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PARALLEL_CALLS = 40
FOLDER = Path(__file__).parent
RESULTS = FOLDER / "results"

SYSTEM_PROMPT = (
    "You classify X Community Notes. Answer with one JSON object and nothing else: "
    '{"political": true or false, "topic": "<a few words>"}. '
    "political is true when the post or note is about politics or a divisive topic: politicians and parties "
    "(e.g. Trump), elections, government policy, immigration, abortion, gender, race, guns, wars such as "
    "Israel/Gaza or Russia/Ukraine, vaccines and other culture-war subjects."
)


def build_prompt(note: dict) -> str:
    tweet = note["tweet"] or {}
    author = tweet.get("author_name") or "unknown"
    return f"Post by {author}:\n{tweet.get('text') or '(post text not stored)'}\n\nCommunity Note:\n{note['note_text']}"


def classify(note: dict) -> None:
    out_path = RESULTS / f"{note['note_id']}.json"
    if out_path.exists():
        return
    completed = subprocess.run(
        ["claude", "-p", "--model", "haiku", "--system-prompt", SYSTEM_PROMPT, "--tools", "",
         "--strict-mcp-config", "--no-session-persistence", "--output-format", "json"],
        input=build_prompt(note), capture_output=True, text=True, cwd="/tmp", timeout=300,
    )
    if completed.returncode != 0:
        print(f"{note['note_id']} failed: {completed.stderr[:300]}", file=sys.stderr)
        return
    reply = json.loads(completed.stdout)["result"]
    out_path.write_text(json.dumps({"note_id": note["note_id"], "reply": reply}))


def main() -> None:
    RESULTS.mkdir(exist_ok=True)
    notes = json.loads((FOLDER / "helpful_notes.json").read_text())
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else len(notes)
    with ThreadPoolExecutor(PARALLEL_CALLS) as pool:
        list(pool.map(classify, notes[:limit]))
    print(f"{len(list(RESULTS.glob('*.json')))} answers saved")


main()
