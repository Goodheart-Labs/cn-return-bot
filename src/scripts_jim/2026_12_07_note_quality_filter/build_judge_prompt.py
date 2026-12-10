"""Write a note judge's prompt with its few-shot examples (GOO-924).

For a version such as v3, judge_prompt_v3.md holds the instructions with an
{examples} marker, and fewshot_v3.csv lists the training notes picked as
examples, in the order they appear, each with its rating. An example shows what our note writer read about
the post (data/judge_inputs/, from build_judge_inputs.ts), our note and how the
crowd rated it, and nothing else. The prompt lands in data/judge_prompt_<version>.md,
which git ignores like the other data, and run_judge.py --prompt reads it.
A {x_note_examples} marker is replaced by docs/x-note-examples.md, the 100
rated notes by many writers that the Claude Code note writer reads, one
heading level deeper.

  python3 src/scripts_jim/2026_12_07_note_quality_filter/build_judge_prompt.py v3
"""

import argparse
import csv
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
INPUTS = HERE / "data" / "judge_inputs"
X_NOTE_EXAMPLES = HERE.parents[2] / "docs" / "x-note-examples.md"
RATING_NAMES = {"helpful": "Helpful", "not_helpful": "Not Helpful"}
# An example sits two heading levels below the prompt's "# Examples".
EXAMPLE_HEADING_DEPTH = 2


def example(number: int, note_id: str, label: str) -> str:
    text = (INPUTS / f"{note_id}.md").read_text().strip()
    nested = re.sub(r"^(#+ )", "#" * EXAMPLE_HEADING_DEPTH + r"\1", text, flags=re.MULTILINE)
    return f"## Example {number}\n\n{nested}\n\n### How the crowd rated our note\n\n{RATING_NAMES[label]}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("version", help="The prompt version, such as v3")
    version = parser.parse_args().version
    with (HERE / f"fewshot_{version}.csv").open() as file:
        picks = list(csv.DictReader(file))
    examples = "\n\n".join(example(number, pick["note_id"], pick["label"]) for number, pick in enumerate(picks, 1))
    out = HERE / "data" / f"judge_prompt_{version}.md"
    writer_examples = re.sub(r"^(#+ )", r"#\1", X_NOTE_EXAMPLES.read_text(), flags=re.MULTILINE)
    prompt = (HERE / f"judge_prompt_{version}.md").read_text().replace("{examples}", examples).replace("{x_note_examples}", writer_examples)
    out.write_text(prompt)
    print(f"{len(picks)} examples -> {out}")


if __name__ == "__main__":
    main()
