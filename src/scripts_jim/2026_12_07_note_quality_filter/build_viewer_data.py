# /// script
# dependencies = ["python-dotenv"]
# ///
"""Write the data of the failure viewer page (GOO-912).

The page lives at /admin/note-failures on the website's development server and
reads data/failures.json, which git ignores, because the explanations retell
whole posts. It lists the notes of labels.csv, which are the unhelpful notes of
the training split, with their categories and the explanation from
~/dev/data/goo-912/explanations/. Each --judge-run (it may be given more than
once) also lists every other note of the split that run judged, without
categories, and adds the run's answer to each note. Each helpful training note
that the first judge (v1) rejected carries the categories of
judge_miss_labels.csv and the explanation from
~/dev/data/goo-912/judge_misses/v1/, and each note of fewshot_<version>.csv
(--fewshot, v2 by default) carries why it was picked as a few-shot example.
A run with several samples shows its first sample.
The page also lists every judge run that kept its prompt in
data/judge/<run>/prompt.md, with a line on what that version changed
(PROMPT_SUMMARIES), and shows each prompt in full on a click.
It also translates every post, quoted post and note that is not in English with
Gemini, and keeps the translations in data/translations.json, so a second run
asks only about new notes.

  uv run --script src/scripts_jim/2026_12_07_note_quality_filter/build_viewer_data.py --judge-run v1 --judge-run v2c --judge-run v4 --judge-run v8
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
# The judge run whose rejections of helpful notes were explained and labelled.
JUDGE_MISS_RUN = "v1"
JUDGE_MISSES = Path.home() / "dev/data/goo-912/judge_misses" / JUDGE_MISS_RUN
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


# The categories of judge_miss_categories.md, in the order of its table.
JUDGE_MISS_CATEGORIES = [
    ("media", "Misjudged the media", "The false claim sat in the image or video: AI-made, staged, old or miscaptioned. The judge looked only at the words, or dropped the note because it could not check the media itself."),
    ("read_as_joke", "Took it for a joke or opinion", "The judge read a false claim of fact as a joke, a meme, an opinion, a hint or a panicked question."),
    ("main_point_too_narrow", "Main point read too narrowly", "The judge took the false part of the post for a side detail."),
    ("context_not_enough", "Wanted proof, not context", "The note showed the claim was unverified, a paid ad or missing key context, and the judge accepted only a claim proven false."),
    ("controversy_rule", "Controversy rule overused", "The judge rewrote a correct note to grant what is true or to win over the author's side, often on topics that are not controversial."),
    ("source_strictness", "Source did not back a detail", "A link was weak or did not mention a side detail, and the judge held that against a note whose main claim was right."),
    ("wording_rewrite", "Rewrote over wording", "The judge agreed with the note but rewrote it over one word, or because it did not say outright what is false."),
    ("could_not_open_source", "Could not open a source", "A source would not load for the judge, so it treated the claim as unsupported."),
    ("judge_fact_error", "Got a fact wrong", "The judge made a factual mistake of its own."),
    ("our_data_artifact", "Misled by our stored data", "The judge saw &quot; codes in our stored note text, or judged after a date in the note had passed."),
    ("judge_right", "The judge had a point", "The note had a real error or a bad source that raters let pass, and the judge caught it."),
]


def read_labels(path: Path, explanation_of) -> dict[str, dict]:
    with path.open() as file:
        return {
            row["note_id"]: {
                "primary": row["primary"],
                "secondary": [label for label in row["secondary"].split(";") if label],
                "summary": row["summary"],
                "explanation": explanation_of(row["note_id"]),
            }
            for row in csv.DictReader(file)
        }


def as_categories(categories: list[tuple[str, str, str]]) -> list[dict]:
    return [{"id": id, "label": label, "description": description} for id, label, description in categories]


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


# What each judge version changed, in climb.md's words. A run without an entry
# here stops the build, so every new version gets its line.
PROMPT_SUMMARIES = {
    "v1": "The first prompt: Jim's criteria, without examples. The judge read only the post and the note.",
    "v2": "Adds the question whether the crowd will rate the note helpful, and 18 few-shot examples. It ran inside the repository and read its CLAUDE.md.",
    "v2c": "v2's prompt, run again outside the repository. The baseline.",
    "v3": "Adds three sentences on how raters judge, and says that submit means the crowd will likely rate the note helpful.",
    "v4": "Adds that a note on a live dispute must convince raters who usually disagree.",
    "v5": "Adds that raters reject a note that answers something the author did not say. Dropped.",
    "v6": "v4, plus the judge's probability that the crowd rates the note helpful.",
    "v7": "v6, plus the 100 rated notes by other writers that the Claude Code note writer reads. Dropped.",
    "v8": "v6's prompt, with the judge run without any tools. The recommended checkpoint.",
}


def prompt_versions() -> list[dict[str, str]]:
    runs = sorted(path.parent.name for path in (HERE / "data" / "judge").glob("*/prompt.md"))
    return [{"run": run, "summary": PROMPT_SUMMARIES[run]} for run in runs]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--judge-run", action="append", default=[], help="A run of run_judge.py whose answers the page shows")
    parser.add_argument("--fewshot", default="v2", help="The prompt version whose few-shot examples the page marks")
    args = parser.parse_args()
    load_dotenv(HERE.parents[2] / ".env")
    with (HERE / "split.csv").open() as file:
        split = {row["note_id"]: row for row in csv.DictReader(file)}
    failures = read_labels(HERE / "labels.csv", explanation)
    judge_misses = read_labels(
        HERE / "judge_miss_labels.csv",
        lambda note_id: json.loads((JUDGE_MISSES / f"{note_id}.json").read_text())["explanation"],
    ) if JUDGE_MISS_RUN in args.judge_run else {}
    with (HERE / f"fewshot_{args.fewshot}.csv").open() as file:
        few_shot = {row["note_id"]: row["reason"] for row in csv.DictReader(file)}
    judge_dirs = {run: HERE / "data" / "judge" / run for run in args.judge_run}
    judged = {run: {path.stem for path in judge_dir.glob("*.json") if "." not in path.stem} for run, judge_dir in judge_dirs.items()}
    notes = [
        {
            "noteId": note_id, "split": split[note_id]["split"], "label": split[note_id]["label"], "writer": split[note_id]["bot_name"],
            "failure": failures.get(note_id), "judgeMiss": judge_misses.get(note_id), "fewShot": few_shot.get(note_id),
        }
        for note_id in split
        if note_id in failures or any(note_id in ids for ids in judged.values())
    ]
    OUT.parent.mkdir(exist_ok=True)
    translated = translations([note["noteId"] for note in notes])
    for note in notes:
        note["translations"] = {key: text for key, text in translated[note["noteId"]].items() if text}
        note["judges"] = {}
        for run, judge_dir in judge_dirs.items():
            if note["noteId"] in judged[run]:
                answer = json.loads((judge_dir / f"{note['noteId']}.json").read_text())
                note["judges"][run] = {"decision": answer["decision"], "reason": answer["reason"], "note": answer.get("note") or None}
    OUT.write_text(json.dumps({"judgeRuns": args.judge_run, "categories": as_categories(CATEGORIES), "judgeMissCategories": as_categories(JUDGE_MISS_CATEGORIES), "promptVersions": prompt_versions(), "notes": notes}, indent=1))
    print(f"{len(notes)} notes -> {OUT}")


if __name__ == "__main__":
    main()
