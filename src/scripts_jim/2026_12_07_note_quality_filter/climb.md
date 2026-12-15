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

Validation, 2 samples each: v4 passed 66% of helpful (v2c 39%) and 43% of unhelpful notes (v2c 21%), J 0.23 against 0.18. The 90% interval of the difference is -0.10 to +0.20, so this is no clear gain. v4 is mostly looser than v2c in both directions, and with only 14 unhelpful notes in validation each of them moves the unhelpful pass share by 7 points.

The unhelpful notes v4 still passes mostly answer something the post did not really say: a technicality ("the fundraiser is for her parents"), a present tense read as "new", "unpunished" where the post never said it. That is v3's "what an ordinary reader comes away believing" applied too eagerly.

## v5: the counterweight to reading too much into a post

Hypothesis: one sentence saying raters also reject a note that answers something the author did not say or mean, or whose correction leaves the post's point standing, stops those notes without losing the helpful notes v3 and v4 rescued.

Test: the 32 unhelpful training notes, 2 samples each, and the 22 targeted helpful notes v4 passed at least once, 3 samples each.

Result: no. v5 passed 27% of the unhelpful notes (v4 25%) and 68% of the helpful ones (v4 77%, on notes chosen because v4 passed them, so v4's number is somewhat high). The sentence costs helpful notes and stops no unhelpful ones. Hypothesis rejected, and v4 stays the best version. The unhelpful notes v4 passes look right to the judge even when it is told to look for this failure, so a sentence in the prompt does not reach them.

## v6: the judge's probability

Hypothesis: v4's own decisions sit at a loose point. If the judge also gives its probability that the crowd rates the note helpful, a cut-off on that probability, chosen on the training notes, passes about as many helpful notes with fewer unhelpful ones.

Change: v4 plus one line asking for p_helpful, which `run_judge.py` now accepts as an extra field. The decision rule is unchanged.

Test: the whole training diagnosis set, 1 sample each.

Result: the probability separates helpful from unhelpful training notes with an AUC of 0.80, but no cut-off beats the judge's own decision by much: J stays between 0.45 and 0.50 for cut-offs from 0.4 to 0.6, against 0.45 for its own decision (1 sample). Hypothesis rejected: the judge's decisions already sit at a reasonable point on its curve.

Two more checks on the existing runs:
- Two samples of the same note disagree on about 10% of notes (v4) to 18% (v2c), and averaging them barely changes the separation. Noise between samples is not the problem.
- v4 separates helpful from unhelpful with an AUC of 0.74 on the training notes but 0.59 to 0.63 on validation. The training gains are partly fitted to the training notes the sentences were written from. More rule sentences look like a dead end.

## v7: the writer's 100 rated examples

Hypothesis: the judge learns the crowd's taste better from many rated examples than from rules. `docs/x-note-examples.md`, the 100 rated notes by many writers that the Claude Code note writer reads, gives it five times more examples than our 18. None of them is chosen by us, and none shares a post with a training or validation note.

Change: v6 plus the 100 examples after our 18.

Test: the whole training diagnosis set, 1 sample each, against v6.

Result: no. v7 passed 77% of helpful and 34% of unhelpful training notes, J 0.43 against v6's 0.45, with the same AUC of 0.80, and it cost $155 for the 123 notes, three times v6, because the prompt grew to 290 KB. Hypothesis rejected: more rated examples by other writers do not teach the judge anything our 18 do not.

## v8: no research

Hypothesis: the judge's own web research makes it worse at predicting raters. Raters mostly judge from the post, the note and its links, while the judge often rejects a note over a source it could not open or a detail it looked up. v6's prompt never asks for research, and the judge does it on its own.

Change: v6's prompt, run with `--no-tools`, so the judge has no tools at all.

Test: the whole training diagnosis set, 1 sample each, against v6.

Result: v8 passed 78% of helpful and 31% of unhelpful training notes, J 0.47 against v6's 0.45 (90% interval of the difference -0.09 to +0.14), AUC 0.78 against 0.80. It costs $0.39 a judgement against $0.42 and takes 14 s against 19 s. v6 rarely used its tools anyway. The research neither helps nor hurts, so the cheaper judge without tools is the better checkpoint.

## Where the climb stands

The training J climbed from 0.28 (v2c) to about 0.45 (v4, v6, v8) and stays there through three more ideas. On validation v4 reached 0.23 against v2c's 0.18, which is within noise. Validation has only 14 unhelpful notes, so one of them flips the unhelpful pass share by 7 points, and the 90% interval of a difference in J between two versions is about 0.3 wide. Validation cannot tell apart versions that differ by less than about 0.15.

Validation for v8, 2 samples each: it passed 67% of helpful and 43% of unhelpful notes, J 0.25 (v4 0.23, v2c 0.18). Its probability separates the validation notes with an AUC of 0.72, while the decisions of v4 and v2c reach only 0.59 to 0.63 there. A cut-off on the probability could therefore trade helpful notes for unhelpful ones better than the decision, but choosing that cut-off on validation would fit it to validation, so it would have to be chosen on the training notes.

## Checkpoints for the test set

- v2c: the baseline, `data/judge_prompt_v2.md` with tools.
- v4: `data/judge_prompt_v4.md` with tools, the best rule sentences.
- v8: `data/judge_prompt_v6.md` without tools (`--no-tools`), which is v4 plus the probability. The recommended one.

## X's own score, for comparison

`evaluate_x_score.py` reads the scores our pipeline recorded in `pipeline_scores` for the runs that wrote the training and validation notes, and scores thresholds on each. The one that matters is X's `claim_opinion_score` from the `evaluate_note` endpoint (score type `evaluation`), which 272 of the 320 notes have.

- X's score separates helpful from unhelpful notes with an AUC of 0.75 on training (37 unhelpful notes) and 0.58 on validation (9 unhelpful notes), 0.72 over both. The validation number is mostly noise: the split is random, not by time, and both sets come from the same months and account.
- On training the best threshold, about 0.24, passes 57% of helpful and 19% of unhelpful notes (J 0.38). The same threshold on validation passes 62% and 56% (J 0.06).
- On the same notes the v8 judge's probability reaches an AUC of 0.79 on the training diagnosis set and 0.78 on validation, against X's 0.77 and 0.58. The average of the two ranks reaches 0.85 and 0.71. The judge's training number is optimistic, because its prompt was written from those notes.
- Our own gates' scores barely separate the notes: materiality 0.49 to 0.77 depending on the part and split, the source check 0.50 (it passed every note). The note rater reaches 0.74 on both, but only 168 notes have it.

## Test set

Jim ran only v8 on the test set, 3 samples per note, after the climb ended. It passed 71% of the 67 helpful and 23% of the 13 unhelpful notes, J 0.48, precision 94%, and its probability separates them with an AUC of 0.78. Validation gave J 0.25 and AUC 0.72. With 13 unhelpful notes each one moves the unhelpful share by about 8 points, so the gap between the two is within noise.

Threshold chosen on training, checked on validation: the threshold on X's score with the best training J is 0.337. On training it passes 54% of helpful and 14% of unhelpful notes (5 of 37), J 0.41. On validation it passes 55% of helpful and 44% of unhelpful notes (4 of 9), J 0.11. Thresholds with almost the same training J, such as 0.12, give a validation J of -0.02, so the validation result depends heavily on a few of its 9 unhelpful notes.

The same threshold of 0.337 on the test set, which Jim asked for after v8's test run: of the 66 test notes with a score, it passes 60% of helpful and 46% of unhelpful notes (6 of 13), J 0.14, and X's score has an AUC of 0.64 there. On the same 66 notes v8 passes 64% of helpful and 23% of unhelpful notes, J 0.41, AUC 0.75. The average of the two rankings reaches 0.73, so adding X's score does not help v8 on the test notes.

## Fable as the judge (GOO-974)

v8's setup with Claude Fable 5.2 in place of Claude Opus 5.5: the same prompt (`data/judge_prompt_v6.md`), the writer's full input, no tools and high effort. The run is `v8-fable`, with the same sample counts as v8's Opus answers: 2 per note on validation and 3 on test.

| Set | Judge | Pass helpful | Pass unhelpful | J | Precision | AUC |
|---|---|---|---|---|---|---|
| Validation (66 helpful, 14 unhelpful) | Opus | 67% | 43% | 0.25 | 88% | 0.72 |
| Validation | Fable | 87% | 43% | 0.44 | 91% | 0.82 |
| Test (67 helpful, 13 unhelpful) | Opus | 71% | 23% | 0.48 | 94% | 0.78 |
| Test | Fable | 84% | 26% | 0.58 | 94% | 0.77 |

Fable passes many more helpful notes and about the same share of unhelpful ones. The 90% interval of Fable's J minus Opus's J is +0.02 to +0.38 on validation and +0.02 to +0.18 on test, so the gain is above zero on both sets. Its probability separates the notes better than Opus's on validation and as well on test.

A Fable judgement costs about $0.62 against Opus's $0.32, and takes 10 s against 15 s. Thinking took the same number of tokens on the pilot note (about 380 each), so the cost doubles only because Fable's tokens cost twice as much. The whole run, 400 judgements and one pilot, cost $251 of API-equivalent cost on Jim's main account. The first judgement of a run costs about $2.80, because it writes the shared prompt into the cache. A later sample of the same note cost as much as its first, so the note's own input is not served from the cache across Claude Code sessions.
