"""Joins the Haiku answers in results/ with helpful_notes.json and writes
political_notes.json: every note Haiku called political, with its links."""
import json
import re
from pathlib import Path

FOLDER = Path(__file__).parent
notes = {note["note_id"]: note for note in json.loads((FOLDER / "helpful_notes.json").read_text())}
political, unparsed = [], []
for path in (FOLDER / "results_political").glob("*.json"):
    answer = json.loads(path.read_text())
    match = re.search(r"\{.*\}", answer["reply"], re.S)
    if not match:
        unparsed.append(answer)
        continue
    verdict = json.loads(match.group(0))
    if verdict["political"]:
        note = notes[answer["note_id"]]
        political.append({
            "x_account": note["x_account"],
            "topic": verdict["topic"],
            "submitted_at": note["submitted_at"][:10],
            "tweet_url": f"https://x.com/i/status/{note['tweet_id']}",
            "note_url": f"https://x.com/i/birdwatch/n/{note['note_id']}",
            "tweet_text": (note["tweet"] or {}).get("text"),
            "note_text": note["note_text"],
        })
political.sort(key=lambda row: row["submitted_at"])
(FOLDER / "political_notes.json").write_text(json.dumps(political, indent=2, ensure_ascii=False))
print(f"{len(political)} political of {len(notes)}, {len(unparsed)} unparsed")

lines = [f"# Helpful X notes on political or divisive topics\n\n{len(political)} of {len(notes)} notes rated helpful, as classified by Haiku on 2026-12-11.\n"]
for row in reversed(political):
    lines.append(f"- {row['submitted_at']} ({row['x_account']}) {row['topic']}: {row['note_url']}")
(FOLDER / "political_notes.md").write_text("\n".join(lines) + "\n")


def read_verdicts(question: str) -> dict:
    verdicts = {}
    for path in (FOLDER / f"results_{question}").glob("*.json"):
        answer = json.loads(path.read_text())
        verdicts[answer["note_id"]] = json.loads(re.search(r"\{.*\}", answer["reply"], re.S).group(0))
    return verdicts


partisan = read_verdicts("partisan")
ranked = sorted(notes.values(), key=lambda note: (-partisan[note["note_id"]]["score"], note["submitted_at"]))
lines = [f"# Helpful X notes by how strongly they go against one political group\n\nHaiku's score from 0 to 10, 2026-12-11.\n"]
for note in ranked:
    verdict = partisan[note["note_id"]]
    if verdict["score"] == 0:
        break
    lines.append(f"- {verdict['score']} against {verdict['group']} ({note['x_account']}, {note['submitted_at'][:10]}): "
                 f"https://x.com/i/birdwatch/n/{note['note_id']}\n  {verdict['reason']}")
(FOLDER / "partisan_notes.md").write_text("\n".join(lines) + "\n")
