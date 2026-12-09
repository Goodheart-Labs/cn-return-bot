"""Write the second note judge's prompt with its few-shot examples (GOO-924).

judge_prompt_v2.md holds the instructions with an {examples} marker.
fewshot.csv lists the training notes picked as examples, in the order they
appear, each with its rating. An example shows what our note writer read about
the post (data/judge_inputs/, from build_judge_inputs.ts), our note and how the
crowd rated it, and nothing else. The prompt lands in data/judge_prompt_v2.md,
which git ignores like the other data, and run_judge.py --prompt reads it.

  python3 src/scripts_jim/2026_12_07_note_quality_filter/build_judge_prompt.py
"""

import csv
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
INPUTS = HERE / "data" / "judge_inputs"
OUT = HERE / "data" / "judge_prompt_v2.md"
RATING_NAMES = {"helpful": "Helpful", "not_helpful": "Not Helpful"}
# An example sits two heading levels below the prompt's "# Examples".
EXAMPLE_HEADING_DEPTH = 2


def example(number: int, note_id: str, label: str) -> str:
    text = (INPUTS / f"{note_id}.md").read_text().strip()
    nested = re.sub(r"^(#+ )", "#" * EXAMPLE_HEADING_DEPTH + r"\1", text, flags=re.MULTILINE)
    return f"## Example {number}\n\n{nested}\n\n### How the crowd rated our note\n\n{RATING_NAMES[label]}"


def main() -> None:
    with (HERE / "fewshot.csv").open() as file:
        picks = list(csv.DictReader(file))
    examples = "\n\n".join(example(number, pick["note_id"], pick["label"]) for number, pick in enumerate(picks, 1))
    OUT.write_text((HERE / "judge_prompt_v2.md").read_text().replace("{examples}", examples))
    print(f"{len(picks)} examples -> {OUT}")


if __name__ == "__main__":
    main()
