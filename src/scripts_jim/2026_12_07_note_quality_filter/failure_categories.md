# Why our unhelpful X notes failed (GOO-912)

These are the 41 not-helpful notes of the training split (`split.csv`). An Opus subagent at high effort explained each one (`explain_prompt.md`). The explanations are in `~/dev/data/goo-912/explanations/`, outside the repository, because they retell full posts. Claude read all 41 and gave each note one main reason and any further reasons (`labels.csv`). `count_categories.py` counts them.

## The categories

| Category | What it means | Main reason | Any reason |
|---|---|---|---|
| Nothing to correct | The post was opinion, a joke, satire, open fiction, hyperbole, an unverifiable first-person claim, or accurate in its gist. Any note on it could only nitpick. | 17 (41%) | 32 (78%) |
| Wrong or unsupported | The note's central claim was false, or it stated as fact something its sources do not show. | 8 (20%) | 10 (24%) |
| Took a side | In a live dispute, the note stated one party's contested position as settled, leaned on an interested party's own word, or picked only the facts that favour one side. | 6 (15%) | 21 (51%) |
| Wrong target | The post was misleading, but the note corrected a side detail, a literal reading of a loose word, or a claim the post never made, and left the misleading part standing. | 6 (15%) | 18 (44%) |
| No clear correction | The note listed true facts but never said what is wrong with the post. | 3 (7%) | 7 (17%) |
| Hostile rater pool | The note was accurate and fair, and the fans or partisans who rated it rejected it anyway. | 1 (2%) | 4 (10%) |
| Weak sources | An advocacy group, the post itself, a neo-Nazi site, or pages about a different event. | 0 | 15 (37%) |
| Unclear | No convincing reason. | 0 | 0 |

The main reasons add up to 100%. The "any reason" column adds up to far more, because most notes failed for two or three reasons at once.

The test that separates the two biggest categories: would a reader who believes the post come away believing something false that matters? If not, the note is in "Nothing to correct". If so, and the note aimed elsewhere, it is in "Wrong target".

## Patterns across categories

- Five of the eight "Wrong or unsupported" notes were wrong about what the attached image or video shows. Three trusted the image describer's guess as fact: a GTA VI screenshot became "a photo of Chicago", a goose video "shows no goose", and a wrong camera date stamp made 2026 footage "from 2020". Two matched the post to an older, different event.
- Topic is a strong risk factor. 11 of the 41 posts are about Israel and Palestine, 8 about a sexual assault or killing case, and 4 about a fan war. These topics are where "Took a side" and "Hostile rater pool" happen.
- Only 4 of the 41 are Claude Code notes. Three of them are "Nothing to correct" and one is "Wrong target". 36 come from the pipeline (simple-bot) and 1 from the Sonnet 5.5 agent.

## Why these categories

There is no single correct ontology here. The categories overlap, and the boundaries are fuzzy. These choices were made on purpose.

1. **X's rating tags are not the categories.** The tags record what a rater felt, not what went wrong. "Missing key points" was ticked on nearly every note in every category. "Incorrect" was ticked on notes whose facts were right, when raters disagreed with the framing, for example on the Gaza famine note and the Kim Soo-hyun note.
2. **The categories describe the note, not the pipeline.** Sorting by mechanism would be more useful for engineering, for example "the image describer guessed", "search found the wrong event" or "the writer dropped the research's best point". But a filter after drafting sees only the post, the note and the sources. So each category has to be recognisable from those three things.
3. **Topic is a risk factor, not a reason.** A note on a Gaza post does not fail because it is about Gaza. It fails because it takes a side or because the raters are one-sided, and topic makes both more likely.
4. **The categories follow the questions a careful writer asks in order.** Should this post get a note at all? Is the note aimed at the misleading part? Is what it says true, sourced and neutral? Does it say plainly what is wrong? Each category is a "no" to one of these.
5. **The main reason is the fault most raters reacted to.** In practice this is the reason the explanation ranked first, checked against the most-ticked tags. It is not always the first question in the list above that fails. The Malmö note, for example, is filed under "Wrong or unsupported", because its false claims drew most of the anger, although it also corrected a claim the post never made.

The fuzziest boundaries are these:

- **Nothing to correct against Wrong target.** Both often look like nitpicking. The difference is whether the post itself was misleading.
- **Took a side against Wrong or unsupported.** If the matter is contested, such as a campus ruling or a famine finding, stating one side as fact counts as taking a side. If it is checkable, such as what a video shows, it counts as wrong.
- **Wrong target against No clear correction.** The first aims at the wrong claim. The second aims at the right claim but never says so.

## Caveats

- The explanations are Opus's hypotheses, not ground truth. Nobody can see which rater ticked which tag. The subagents saw the tag counts, so they partly explain the tags rather than discover reasons on their own.
- One coder (Claude) assigned the categories, with no second rater to check agreement.
- 41 notes is a small sample, and only 4 of them are Claude Code notes. Claude Code writes longer, better-sourced notes, so its failures may be distributed differently.
- Only failures were studied. It is unknown how many helpful notes would also look like "Nothing to correct" or "Took a side". A filter needs that comparison.
