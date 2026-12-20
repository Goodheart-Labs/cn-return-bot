"""Builds the page of the 47 helpful notes that Haiku scored 7 or 8 for going
against one political group. The topics are short summaries written by hand."""
import html
import json
import re
import sys
from pathlib import Path

FOLDER = Path(__file__).parent
SECTIONS = [
    ("Score 8", [
        ("2087586365508915485", "COVID vaccine sceptics, on the \"82% miscarriage\" figure"),
        ("2050588711453065449", "Trump supporters, on a fabricated Truth Social repost"),
        ("2113395982587089344", "Republicans in the Ohio race, on court records of Amy Acton's stepfather"),
        ("2104986670290305031", "Manchester City fans, on the redacted commission names"),
        ("2074156053529313482", "MAGA, saying Trump asked FIFA to review a red card"),
        ("2085547900990607635", "Trump supporters, on Iowa gas being $3.79 and not $1.85"),
        ("2063348739071148149", "Pro-Russia accounts, on a video of an ambulance strike in Kherson"),
    ]),
    ("Score 7, against the right", [
        ("2115834036530585909", "Trump rally stabbing that never happened"),
        ("2108747928567246952", "The US did not acquire Greenland"),
        ("2106209921700151716", "National debt under Trump"),
        ("2067370435357167720", "Iran deal has no uranium terms"),
        ("2066349036093726875", "Daniel Cormier posted the UFC screenshots himself"),
        ("2094546533832183828", "Claim from a satire site"),
        ("2089172289858183211", "Made-up Tom Homan quotes"),
        ("2090357654330003486", "AI-made video"),
        ("2052149320296591820", "Gas price above last year"),
        ("2062074685882613988", "Sora video of a car seizure"),
        ("2112596019640738135", "Second note on Acton's stepfather"),
        ("2064108887851086262", "Ballot envelopes from 2018, not current"),
        ("2093074363012481182", "NFL quarterbacks' voter registration"),
        ("1983018793870798952", "EBT recipients' citizenship"),
        ("2088930297303765419", "\"Epstein island\" clip is from the film The Cell"),
        ("2073209936197124290", "H-1B and a museum exhibit"),
        ("2104405361931305459", "Darién Gap footage from 2023"),
        ("2105560515925713293", "Schalke ultras in Dublin, not migrants"),
        ("2098873423690936734", "The video is from Peru"),
        ("2038596939051372903", "Japan has no laws banning halal food or mosques"),
        ("1984833156524945848", "Stabbing not declared Islamic terror"),
        ("2119125865036410951", "Poland, anti-Tusk claim"),
        ("2065260356684194276", "\"LGBTP\" is a 4chan hoax"),
        ("2068036897608188209", "Starmer did not legalise cousin marriage"),
        ("2082232456103481495", "Farage was not invited because he is no longer an MP"),
        ("2086913096489332938", "Second \"82% miscarriage\" note"),
        ("2125331518419603679", "Measles deaths compared with vaccine deaths"),
        ("2014257719570727028", "Holocaust denial claims about Auschwitz"),
        ("2071178213594714278", "David Irving's claims were rejected in court"),
        ("2055597290870444444", "Raul Hilberg testimony taken out of context"),
        ("2071703636535918596", "Ukrainian nationalists and the Volhynia massacres"),
        ("2112347251095818406", "Alberta separatism poll"),
        ("2093467811230470149", "Irish republicans and the Good Friday Agreement"),
        ("2073247394049708135", "Japan occupation history"),
    ]),
    ("Score 7, against the left or pro-Palestinian groups", [
        ("2072418368750018701", "Supreme Court ruling on trans athletes"),
        ("2088272949338153385", "Study evidence on trans athletes"),
        ("2088687343439929486", "Darren Wilson was never charged"),
        ("2078547607971041496", "No Burnham aid policy was announced"),
        ("2095107191518728209", "Russia as a threat to the UK, aimed at Labour's left"),
        ("2060409076115288212", "\"Gaza\" video is from an Egyptian TV drama"),
    ]),
]


def read_partisan_verdicts() -> dict:
    verdicts = {}
    for path in (FOLDER / "results_partisan").glob("*.json"):
        answer = json.loads(path.read_text())
        verdicts[answer["note_id"]] = json.loads(re.search(r"\{.*\}", answer["reply"], re.S).group(0))
    return verdicts


def render_row(note: dict, verdict: dict, topic: str) -> str:
    note_url = f"https://x.com/i/birdwatch/n/{note['note_id']}"
    post_url = f"https://x.com/i/status/{note['tweet_id']}"
    note_text = html.unescape(note["note_text"])
    return (
        f'<tr><td class="s">{verdict["score"]}</td>'
        f'<td><b>{html.escape(topic)}</b><span class="g">Against: {html.escape(verdict["group"])}</span>'
        f'<details><summary>Note text</summary><p>{html.escape(note_text)}</p></details></td>'
        f'<td class="d">{note["submitted_at"][:10]}</td>'
        f'<td class="l"><a href="{note_url}">Note</a><a href="{post_url}">Post</a></td></tr>'
    )


def main() -> None:
    notes = {note["note_id"]: note for note in json.loads((FOLDER / "helpful_notes.json").read_text())}
    verdicts = read_partisan_verdicts()
    sections = []
    for heading, entries in SECTIONS:
        rows = "".join(render_row(notes[note_id], verdicts[note_id], topic) for note_id, topic in entries)
        sections.append(
            f'<h2>{html.escape(heading)} <span>{len(entries)}</span></h2><div class="scroll"><table class="stack">'
            f"<thead><tr><th>Score</th><th>Note</th><th>Written</th><th>Links</th></tr></thead><tbody>{rows}</tbody></table></div>"
        )
    template = (FOLDER / "page_template.html").read_text()
    Path(sys.argv[1]).write_text(template.replace("<!--SECTIONS-->", "".join(sections)))


main()
