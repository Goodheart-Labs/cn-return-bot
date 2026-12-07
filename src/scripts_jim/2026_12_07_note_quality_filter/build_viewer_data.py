"""Write the data of the failure viewer page (GOO-912).

The page lives at /admin/note-failures on the website's development server and
reads data/failures.json, which git ignores, because the explanations retell
whole posts. This script joins each note's categories from labels.csv with its
writer from split.csv and the explanation from ~/dev/data/goo-912/explanations/.

  uv run src/scripts_jim/2026_12_07_note_quality_filter/build_viewer_data.py
"""

import csv
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXPLANATIONS = Path.home() / "dev/data/goo-912/explanations"
OUT = HERE / "data" / "failures.json"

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


def main() -> None:
    with (HERE / "split.csv").open() as file:
        writers = {row["note_id"]: row["bot_name"] for row in csv.DictReader(file)}
    with (HERE / "labels.csv").open() as file:
        notes = [
            {
                "noteId": row["note_id"],
                "primary": row["primary"],
                "secondary": [label for label in row["secondary"].split(";") if label],
                "summary": row["summary"],
                "writer": writers[row["note_id"]],
                "explanation": explanation(row["note_id"]),
            }
            for row in csv.DictReader(file)
        ]
    OUT.parent.mkdir(exist_ok=True)
    categories = [{"id": id, "label": label, "description": description} for id, label, description in CATEGORIES]
    OUT.write_text(json.dumps({"categories": categories, "notes": notes}, indent=1))
    print(f"{len(notes)} notes -> {OUT}")


if __name__ == "__main__":
    main()
