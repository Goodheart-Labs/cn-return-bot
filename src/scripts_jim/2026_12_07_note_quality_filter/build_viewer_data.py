# /// script
# dependencies = ["python-dotenv"]
# ///
"""Write the data of the failure viewer page (GOO-912).

The page lives at /admin/note-failures on the website's development server and
reads data/failures.json, which git ignores, because the explanations retell
whole posts. It lists the notes of labels.csv, which are the unhelpful notes of
the training split, with their categories and the explanation from
~/dev/data/goo-912/explanations/. With --judge-run it also lists every other
note of the split that run judged, without categories, and adds the run's
answer to each note.
It also translates every post, quoted post and note that is not in English with
Gemini, and keeps the translations in data/translations.json, so a second run
asks only about new notes.

  uv run src/scripts_jim/2026_12_07_note_quality_filter/build_viewer_data.py
"""

import argparse
import csv
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from dotenv import load_dotenv

sys.path.insert(0, str(Path(__file__).parents[1] / "2026_11_20_tweet_note_prefilter"))
from prod_sql import query  # noqa: E402

HERE = Path(__file__).resolve().parent
EXPLANATIONS = Path.home() / "dev/data/goo-912/explanations"
OUT = HERE / "data" / "failures.json"
TRANSLATIONS = HERE / "data" / "translations.json"
TRANSLATION_MODEL = "google/gemini-3.8-flash"
PARALLEL_TRANSLATIONS = 8
TRANSLATION_PROMPT = """Translate each text that is not in English into English. Give null for a text that is already in English or is missing.
Answer in JSON: {"post": ..., "quoted": ..., "note": ...}

"""

# The categories of failure_categories.md, in the order of its table.
CATEGORIES = [
    ("no_correctable_claim", "Nothing to correct", "The post was opinion, a joke, satire, open fiction, hyperbole, an unverifiable first-person claim, or accurate in its gist."),
    ("wrong_or_unsupported", "Wrong or unsupported", "The note's central claim was false, or it stated as fact something its sources do not show."),
    ("took_a_side", "Took a side", "In a live dispute, the note stated one side's contested position as settled, leaned on an interested party's word, or picked only one side's facts."),
    ("missed_the_misleading_claim", "Wrong target", "The post was misleading, but the note corrected a side detail, a loose word or a claim the post never made."),
    ("unclear_correction", "No clear correction", "The note listed true facts but never said what is wrong with the post."),
    ("hostile_rater_pool", "Hostile rater pool", "The note was accurate and fair, and one-sided raters rejected it anyway."),
    ("weak_sources", "Weak sources", "An advocacy group, the post itself, an extremist site, or pages about a different event."),
]


def explanation(note_id: str) -> str:
    """The explanation without its title line, which only repeats the note id."""
    lines = (EXPLANATIONS / f"{note_id}.md").read_text().splitlines()
    return "\n".join(lines[1:] if lines and lines[0].startswith("# ") else lines).strip()


def fetch_texts(note_ids: list[str]) -> dict[str, dict]:
    """The post, quoted post and note text of each note."""
    id_list = ", ".join(f"'{note_id}'" for note_id in note_ids)
    rows = query(f"""
        select n.note_id, t.text as post, t.referenced_tweet_data ->> 'text' as quoted, n.note_text as note
          from notes n left join tweets t on t.tweet_id = n.tweet_id
         where n.note_id in ({id_list})""")
    return {row["note_id"]: {"post": row["post"], "quoted": row["quoted"], "note": row["note"]} for row in rows}


def translate(texts: dict) -> dict:
    """English translations of the texts that are not in English, null for the rest."""
    request = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        data=json.dumps({
            "model": TRANSLATION_MODEL,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": TRANSLATION_PROMPT + json.dumps(texts, ensure_ascii=False)}],
        }).encode(),
        headers={"Authorization": f"Bearer {os.environ['OPENROUTER_TESTING_KEY']}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        answer = json.loads(json.loads(response.read())["choices"][0]["message"]["content"])
    return {key: answer.get(key) if texts.get(key) else None for key in texts}


def translations(note_ids: list[str]) -> dict[str, dict]:
    cached = json.loads(TRANSLATIONS.read_text()) if TRANSLATIONS.exists() else {}
    missing = [note_id for note_id in note_ids if note_id not in cached]
    if missing:
        texts = fetch_texts(missing)
        with ThreadPoolExecutor(PARALLEL_TRANSLATIONS) as pool:
            cached.update(zip(missing, pool.map(lambda note_id: translate(texts[note_id]), missing)))
        TRANSLATIONS.write_text(json.dumps(cached, indent=1, ensure_ascii=False))
    return cached


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--judge-run", help="A run of run_judge.py whose answers the page shows")
    args = parser.parse_args()
    load_dotenv(HERE.parents[2] / ".env")
    with (HERE / "split.csv").open() as file:
        split = {row["note_id"]: row for row in csv.DictReader(file)}
    with (HERE / "labels.csv").open() as file:
        failures = {
            row["note_id"]: {
                "primary": row["primary"],
                "secondary": [label for label in row["secondary"].split(";") if label],
                "summary": row["summary"],
                "explanation": explanation(row["note_id"]),
            }
            for row in csv.DictReader(file)
        }
    judge_dir = HERE / "data" / "judge" / (args.judge_run or "")
    judged = {path.stem for path in judge_dir.glob("*.json")} if args.judge_run else set()
    notes = [
        {"noteId": note_id, "split": split[note_id]["split"], "label": split[note_id]["label"], "writer": split[note_id]["bot_name"], "failure": failures.get(note_id)}
        for note_id in split
        if note_id in failures or note_id in judged
    ]
    OUT.parent.mkdir(exist_ok=True)
    translated = translations([note["noteId"] for note in notes])
    for note in notes:
        note["translations"] = {key: text for key, text in translated[note["noteId"]].items() if text}
        if note["noteId"] in judged:
            answer = json.loads((judge_dir / f"{note['noteId']}.json").read_text())
            note["judge"] = {"decision": answer["decision"], "reason": answer["reason"], "note": answer.get("note") or None}
    categories = [{"id": id, "label": label, "description": description} for id, label, description in CATEGORIES]
    OUT.write_text(json.dumps({"categories": categories, "notes": notes}, indent=1))
    print(f"{len(notes)} notes -> {OUT}")


if __name__ == "__main__":
    main()
