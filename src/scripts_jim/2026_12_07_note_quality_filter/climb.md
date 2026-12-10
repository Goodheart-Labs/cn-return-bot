# Climbing the note judge (GOO-924)

The goal: a judge prompt that passes as many helpful notes and as few unhelpful notes as it can. A note passes when the judge decides to submit it as it is. `evaluate.py` scores a run by J, the share of helpful notes passed minus the share of unhelpful notes passed. A judge that passes every note, or none, scores 0.

The rules:
- Hypotheses come from the training notes and are tested there, with several samples per note. A note that is a few-shot example of the prompt is never judged with it.
- The validation set is only used to check a version that already improved the training notes, with 2 samples per note, and only as a whole number. Its notes are never read one by one to find ideas.
- The test set is never touched.
- The prompt gives only general guidance on how Community Notes raters judge, never rules aimed at particular posts or topics.

Every run from v2c on uses Jim's notewriter account and a working folder outside the repository, so the judge reads none of the repository's CLAUDE.md files. v1 and v2 ran inside the repository and read them. That is why v2 was measured again as v2c.

## v2c: the baseline

v2's prompt and examples, measured again in the clean setup.

Training notes, 1 sample each: the 91 helpful notes of v1's random 100 that are not few-shot examples, and the 32 unhelpful training notes that are not examples. It passed 37 of 91 helpful (41%) and 3 of 32 unhelpful (9%), for a J of 0.31.

Crossed with the categories of why v1 rejected the same helpful notes, v2 still rejects 13 of 14 "Misjudged the media" notes and 8 of 9 "Took it for a joke or opinion" notes. Its reasons show three patterns:
- On a post that passes off AI-made or old media, it wants a source that names the exact clip, and otherwise calls the note unsupported.
- It reads the post literally: "the post never claims X", where the post plainly leaves readers believing X through a joke, a hint or sarcasm.
- It rewrites a note over a flaw in a side detail or a source, which raters forgive.

## v3: how raters judge

Hypothesis: three general sentences on how raters judge, one per pattern, make the judge pass the helpful notes of those patterns, and pass few more unhelpful notes.

Change: a "How raters judge" section, and decisions that say what submit and rewrite mean for the crowd.

Test: the 27 helpful training notes v2c rejected in the media, joke, context and main-point categories plus 8 it rewrote for other reasons, 3 samples each, and the 32 unhelpful training notes, 2 samples each with v3 and with v2c.
