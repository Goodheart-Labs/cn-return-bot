# Why the first note judge rejected helpful notes (GOO-924)

The first judge (`judge_prompt.md`, run `v1`) read 100 helpful notes of the training split, drawn at random (`run_judge.py --sample 100`, seed 912). It submitted 18 as they were, rewrote 42 and dropped 40. An Opus run at high effort explained each of the 82 it did not submit (`explain_judge_misses.py`, `judge_miss_prompt.md`). It read the note's context file with the raters' votes, the judge's instructions, what the judge read and its answer. The explanations are in `~/dev/data/goo-912/judge_misses/v1/`, outside the repository, because they retell full posts. Claude read all 82 summaries and gave each note one main reason and any further reasons (`judge_miss_labels.csv`).

## The categories

| Category | What it means | Main reason | Of those, dropped | Of those, rewritten | Any reason |
|---|---|---|---|---|---|
| Misjudged the media | The false claim sat in the image or video: AI-made, staged, old or miscaptioned. The judge looked only at the words, or dropped the note because it could not check the media itself. | 16 | 16 | 0 | 19 |
| Took it for a joke or opinion | The judge read a false claim of fact as a joke, a meme, an opinion, a hint or a panicked question. | 13 | 13 | 0 | 26 |
| Main point read too narrowly | The judge took the false part of the post for a side detail. | 4 | 4 | 0 | 7 |
| Wanted proof, not context | The note showed the claim was unverified, a paid ad or missing key context, and the judge accepted only a claim proven false. | 4 | 4 | 0 | 7 |
| Controversy rule overused | The judge rewrote a correct note to grant what is true or to win over the author's side, often on topics that are not controversial. | 10 | 0 | 10 | 14 |
| Source did not back a detail | A link was weak or did not mention a side detail, and the judge held that against a note whose main claim was right. | 6 | 0 | 6 | 25 |
| Rewrote over wording | The judge agreed with the note but rewrote it over one word, or because it did not say outright what is false. | 4 | 0 | 4 | 12 |
| Could not open a source | A source would not load for the judge, so it treated the claim as unsupported. | 5 | 0 | 5 | 9 |
| Got a fact wrong | The judge made a factual mistake of its own. | 5 | 1 | 4 | 10 |
| Misled by our stored data | The judge saw `&quot;` codes in our stored note text, or judged after a date in the note had passed. | 4 | 0 | 4 | 6 |
| The judge had a point | The note had a real error or a bad source that raters let pass, and the judge caught it. | 11 | 2 | 9 | 11 |

## What this shows

- The two decisions fail in different ways. Every dropped note except three was dropped because the judge read the post too narrowly: it looked only at the words and not the media, took a claim for a joke or an opinion, took the false part for a side detail, or wanted the claim proven false. These come from the first paragraph of the judge's instructions.
- Every rewrite of a helpful note came from strictness about a note that was already good enough: the controversy rule, sources, wording, sources that would not load, or our stored data. In 9 rewrites the judge caught a real error. Raters do not hold notes to that standard, so a rewrite is not a disaster, but it throws away a note we know the crowd likes.
- Two of the causes are our own bugs and not the judge's. The `notes` table keeps the note text with `&quot;` in place of quotation marks, and the judge read the post months later without knowing the date of the note. The new input (`build_judge_inputs.ts`) decodes the codes and starts with the date of the note writer's run, and the second prompt asks the judge to judge as of that date.

## The few-shot examples of the second prompt

`fewshot_v2.csv` lists 18 training notes, 9 helpful and 9 not helpful, in the order they appear in the prompt, alternating. Each row says why it was picked. An example shows only what the note writer read, our note and the crowd's rating, never the judge's reasoning.

- The helpful ones are notes the first judge rejected, picked from its four biggest mistakes: media (2), joke or opinion (4, two of them political), main point read too narrowly (1), wanting proof rather than context (1), and the controversy rule (1). No example comes from the categories that are bugs, source loading or the judge being right.
- The not-helpful ones cover the failure categories of `failure_categories.md`: nothing to correct (3), a hostile rater pool (1), wrong or unsupported (2: one wrong because of the image describer, one overclaiming on Israel), took a side (1), wrong target (1) and no clear correction (1). Three of them are notes the first judge submitted.
