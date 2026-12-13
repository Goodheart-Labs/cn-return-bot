"""Builds the write-up of the examples from examples.json, in two forms.

    python3 src/scripts_jim/2026_12_01_epistemics_post_examples/build.py [page.html]

README.md is the record that lives in the repository. With a path as argument it
also writes the same content as a page, which is published as an artifact,
because a list of this many links is easier to use in a browser than in a
terminal.
"""

import html
import json
import sys
from pathlib import Path

FOLDER = Path(__file__).parent
DATA = json.loads((FOLDER / "examples.json").read_text())
KINDS = DATA["kinds"]
EXAMPLES = DATA["examples"]
STRENGTH_LABELS = {"strong": "Strong", "good": "Good", "careful": "Use with care"}
SOURCE_LABELS = {"notes": "Found by our note writers", "web": "Documented case"}
PICKERS = {"jim": "Jim's", "claude": "Claude's"}


def examples_of(kind_id: str) -> list[dict]:
    return [example for example in EXAMPLES if example["kind"] == kind_id]


def picks_of(picker: str) -> list[dict]:
    return [example for example in EXAMPLES if example.get("pick") == picker]


# ---------------------------------------------------------------------------
# README.md
# ---------------------------------------------------------------------------


def markdown_example(example: dict) -> str:
    lines = [f"### {example['title']}", ""]
    lines.append(f"*{example['who']}. {example['where']}, {example['date']}. {example['reach']}*")
    lines.append("")
    lines.append(example["what"])
    if example.get("steps"):
        lines += [""] + [f"- **{step['label']}:** {step['text']}" for step in example["steps"]]
    if example.get("quote"):
        lines += ["", f"> {example['quote']}"]
    lines += ["", "The claim:"]
    lines += [f"- {link['label']}: {link['url']}" for link in example["claim_links"]]
    lines += ["", "Why it is wrong or incomplete:"]
    lines += [f"- {link['shows']} {link['url']}" for link in example["rebuttal_links"]]
    lines += ["", f"Why it is expected: {example['incentive']}"]
    if example.get("caveat"):
        lines += ["", f"Caveat: {example['caveat']}"]
    lines += ["", f"Rating: {STRENGTH_LABELS[example['strength']]}. {SOURCE_LABELS[example['found_by']]}.", ""]
    return "\n".join(lines)


def build_markdown() -> str:
    parts = [f"# {DATA['title']}", "", DATA["intro"], ""]
    for picker, owner in PICKERS.items():
        parts += [f"## {owner} top picks", ""]
        parts += [f"- {example['title']} ({kind_title(example['kind'])})" for example in picks_of(picker)]
        parts.append("")
    for kind in KINDS:
        parts += [f"## {kind['title']}", "", kind["pattern"], ""]
        parts += [markdown_example(example) for example in examples_of(kind["id"])]
    parts += ["## How the search was done", ""]
    for step in DATA["process"]:
        parts += [f"**{step['heading']}** {step['text']}", ""]
    parts += ["## Caveats", ""]
    parts += [f"- {caveat}" for caveat in DATA["caveats"]]
    parts.append("")
    return "\n".join(parts)


def kind_title(kind_id: str) -> str:
    return next(kind["title"] for kind in KINDS if kind["id"] == kind_id)


# ---------------------------------------------------------------------------
# casebook.html
# ---------------------------------------------------------------------------


def escape(text: str) -> str:
    return html.escape(text, quote=True)


def html_link(url: str) -> str:
    return f'<a class="url" href="{escape(url)}" target="_blank" rel="noopener">{escape(url)}</a>'


def html_example(example: dict) -> str:
    claim_links = "".join(
        f'<li><span class="link-label">{escape(link["label"])}</span>{html_link(link["url"])}</li>' for link in example["claim_links"]
    )
    rebuttal_links = "".join(
        f'<li><span class="link-label">{escape(link["shows"])}</span>{html_link(link["url"])}</li>' for link in example["rebuttal_links"]
    )
    quote = f'<blockquote class="claim"><mark>{escape(example["quote"])}</mark></blockquote>' if example.get("quote") else ""
    caveat = f'<p class="caveat"><span class="field">Caveat</span>{escape(example["caveat"])}</p>' if example.get("caveat") else ""
    picker = example.get("pick")
    pick = f'<span class="pill pick {picker}">{PICKERS[picker]} pick</span>' if picker else ""
    steps = "".join(f"<div><dt>{escape(step['label'])}</dt><dd>{escape(step['text'])}</dd></div>" for step in example.get("steps", []))
    steps = f'<dl class="steps">{steps}</dl>' if steps else ""
    return f"""
<article class="case" id="{escape(example['id'])}" data-kind="{escape(example['kind'])}" data-pick="{picker or 'none'}">
  <header>
    <h3>{escape(example['title'])}</h3>
    <p class="meta">{escape(example['who'])} <span class="dot">·</span> {escape(example['where'])} <span class="dot">·</span> {escape(example['date'])} <span class="dot">·</span> {escape(example['reach'])}</p>
    <p class="pills">{pick}<span class="pill {escape(example['strength'])}">{STRENGTH_LABELS[example['strength']]}</span><span class="pill source">{SOURCE_LABELS[example['found_by']]}</span></p>
  </header>
  <p class="what">{escape(example['what'])}</p>
  {steps}
  {quote}
  <div class="links">
    <h4>The claim</h4>
    <ul>{claim_links}</ul>
  </div>
  <div class="links note">
    <h4>Why it is wrong or incomplete</h4>
    <ul>{rebuttal_links}</ul>
  </div>
  <p class="incentive"><span class="field">Why it is expected</span>{escape(example['incentive'])}</p>
  {caveat}
</article>"""


def html_kind(kind: dict) -> str:
    cases = "".join(html_example(example) for example in examples_of(kind["id"]))
    return f"""
<section class="kind" id="{escape(kind['id'])}" data-kind="{escape(kind['id'])}">
  <h2>{escape(kind['title'])}</h2>
  <p class="pattern">{escape(kind['pattern'])}</p>
  {cases}
</section>"""


def build_html() -> str:
    template = (FOLDER / "casebook.html.template").read_text()
    chips = "".join(
        f'<button type="button" class="chip" data-filter="{escape(kind["id"])}">{escape(kind["short"])} <span class="count">{len(examples_of(kind["id"]))}</span></button>'
        for kind in KINDS
    )
    pick_lists = {
        picker: "".join(
            f'<li><a href="#{escape(example["id"])}">{escape(example["title"])}</a><span class="pick-kind">{escape(kind_title(example["kind"]))}</span></li>'
            for example in picks_of(picker)
        )
        for picker in PICKERS
    }
    process = "".join(f"<li><strong>{escape(step['heading'])}</strong> {escape(step['text'])}</li>" for step in DATA["process"])
    caveats = "".join(f"<li>{escape(caveat)}</li>" for caveat in DATA["caveats"])
    replacements = {
        "{{TITLE}}": escape(DATA["title"]),
        "{{INTRO}}": escape(DATA["intro"]),
        "{{COUNT}}": str(len(EXAMPLES)),
        "{{CHIPS}}": chips,
        "{{JIM_PICKS}}": pick_lists["jim"],
        "{{CLAUDE_PICKS}}": pick_lists["claude"],
        "{{KINDS}}": "".join(html_kind(kind) for kind in KINDS),
        "{{PROCESS}}": process,
        "{{CAVEATS}}": caveats,
    }
    for placeholder, value in replacements.items():
        template = template.replace(placeholder, value)
    return template


(FOLDER / "README.md").write_text(build_markdown())
if len(sys.argv) > 1:
    Path(sys.argv[1]).write_text(build_html())
print(f"{len(EXAMPLES)} examples in {len(KINDS)} kinds, {len(picks_of('jim'))} picked by Jim, {len(picks_of('claude'))} picked by Claude")
