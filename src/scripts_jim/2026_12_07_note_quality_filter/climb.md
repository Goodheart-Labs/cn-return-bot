# Climbing the note judge (GOO-924)

The goal: a judge prompt that passes as many helpful notes and as few unhelpful notes as it can. A note passes when the judge decides to submit it as it is. `evaluate.py` scores a run by J, the share of helpful notes passed minus the share of unhelpful notes passed. A judge that passes every note, or none, scores 0.

The rules:
- Hypotheses come from the training notes and are tested there, with several samples per note. A note that is a few-shot example of the prompt is never judged with it.
- The validation set is only used to check a version that already improved the training notes, with 2 samples per note, and only as a whole number. Its notes are never read one by one to find ideas.
- The test set is never touched.
- The prompt gives only general guidance on how Community Notes raters judge, never rules aimed at particular posts or topics.

Every run from v2c on uses a working folder outside the repository, so the judge reads none of the repository's CLAUDE.md files. v1 and v2 ran inside the repository and read them. That is why v2 was measured again as v2c. Every run is on Jim's main account (`JUDGE_ACCOUNT` in `run_judge.py`). For a while on 2026-12-10 the runs were meant to go to the notewriter account, but the devbox's `claude` launcher picks the account from `CLAUDE_ACCOUNT` and ignored the `CLAUDE_CONFIG_DIR` the script set, so they ran on the main account anyway. Jim then chose the main account.

## v2c: the baseline

v2's prompt and examples, measured again in the clean setup.

Training notes, 1 sample each: the 91 helpful notes of v1's random 100 that are not few-shot examples, and the 32 unhelpful training notes that are not examples. It passed 37 of 91 helpful (41%) and 3 of 32 unhelpful (9%), for a J of 0.31.

Validation, 2 samples each: it passed 39% of the 66 helpful and 21% of the 14 unhelpful notes, for a J of 0.18. That is the number to beat.

Crossed with the categories of why v1 rejected the same helpful notes, v2 still rejects 13 of 14 "Misjudged the media" notes and 8 of 9 "Took it for a joke or opinion" notes. Its reasons show three patterns:
- On a post that passes off AI-made or old media, it wants a source that names the exact clip, and otherwise calls the note unsupported.
- It reads the post literally: "the post never claims X", where the post plainly leaves readers believing X through a joke, a hint or sarcasm.
- It rewrites a note over a flaw in a side detail or a source, which raters forgive.

## v3: how raters judge

Hypothesis: three general sentences on how raters judge, one per pattern, make the judge pass the helpful notes of those patterns, and pass few more unhelpful notes.

Change: a "How raters judge" section, and decisions that say what submit and rewrite mean for the crowd.

Test: the 27 helpful training notes v2c rejected in the media, joke, context and main-point categories plus 8 it rewrote for other reasons, 3 samples each, and the 32 unhelpful training notes, 2 samples each with v3 and with v2c.

Result: v3 passed 56% of the targeted helpful notes, all of which v2c had rejected (3 samples each), but it also passed 34% of the unhelpful training notes, against 12% for v2c (2 samples each). Most of the unhelpful notes it now passes are notes on live disputes (Israel, police and assault cases, fan wars, a political video) that took a side, leaned on an interested party's word or argued with an accurate post. v2c had rewritten them, and v3's "submit even if you could word it better" let them through. Hypothesis half confirmed: the three sentences rescue helpful notes, but the judge needs a counterweight on disputes.

## v4: notes must win both sides

Hypothesis: one more general sentence, that a note is shown only when raters who usually disagree both rate it helpful, and what makes a note on a live dispute fail, stops the disputed unhelpful notes without losing the helpful notes v3 rescued.

Test: the same two sets as v3.

Result: on the 32 unhelpful notes v4 passed 25% (v3 34%, v2c 12%), and on the targeted helpful notes 49% (v3 56%). On the whole training diagnosis set, with v2c and v4 both at 2 or more samples per note, v4 passed 70% of helpful and 25% of unhelpful notes, J 0.45 against v2c's 0.28 (90% interval of the difference +0.06 to +0.28). That overstates the gain somewhat: the targeted helpful notes were chosen because v2c's first sample rejected them. Hypothesis confirmed well enough for a validation check.

The unhelpful notes v4 still passes mostly answer something the post did not really say: a technicality ("the fundraiser is for her parents"), a present tense read as "new", "unpunished" where the post never said it. That is v3's "what an ordinary reader comes away believing" applied too eagerly.

## v5: the counterweight to reading too much into a post

Hypothesis: one sentence saying raters also reject a note that answers something the author did not say or mean, or whose correction leaves the post's point standing, stops those notes without losing the helpful notes v3 and v4 rescued.

Test: the 32 unhelpful training notes, 2 samples each, and the 22 targeted helpful notes v4 passed at least once, 3 samples each.
