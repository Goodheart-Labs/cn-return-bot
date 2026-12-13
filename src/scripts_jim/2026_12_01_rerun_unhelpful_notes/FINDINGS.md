# Rerunning the WSDM account's unhelpful notes (GOO-900)

The three newest WSDM Cup notes that X rated not helpful were rerun 64 times each: every combination of the four Claude tweet A/B tests, twice. All 192 runs answered. 133 wrote a note and 59 did not. Scripts: `rerun.ts`, `stub.ts`, `collect.ts`, `productionRates.ts`, `analyze.py`. Raw run folders: `/var/tmp/cn-ab-rerun-2026-12-01/runs/` on the devbox.

## Note rate on the three tweets

| Test | Arm | Note rate | 95% interval | Production note rate (969 tweets, 23 Nov to 1 Dec) |
|---|---|---|---|---|
| claude_x_model | opus_high | 92% | 80% to 97% | 21% |
| | opus_medium | 90% | 78% to 95% | 13% |
| | sonnet_high | 50% | 36% to 64% | 12% |
| | sonnet_medium | 46% | 33% to 60% | 8% |
| claude_x_taste | examples_only | 84% | 76% to 90% | 15% |
| | with_thoughts | 54% | 44% to 64% | 12% |
| claude_x_examples | with | 68% | | 14% |
| | without | 71% | | 14% |
| claude_x_research_nudge | off | 68% | | 16% |
| | on | 71% | | 12% |

The model and the taste sentences both matter, with Holm-corrected p below 0.0001 in a logistic regression with the tweet as a fixed effect. The examples and the research nudge make no difference (p = 0.55 each).

Model and taste add up. Opus without the taste sentences wrote a note in every run. Sonnet at medium effort with them wrote one in 21% of runs.

## Against the production control

An arm that writes fewer notes everywhere would also write fewer here. So the same regression was fitted on the reruns together with every WSDM tweet the note writer answered in production, with an interaction term per test. On the three tweets the effects are far larger than in production. The odds ratio is 0.05 for Sonnet at high effort against Opus at high effort, where production shows 0.5. For the taste sentences it is 0.12, where production shows 0.81. Holm-corrected interaction p is 0.0006 for the model and 0.003 for the taste sentences.

## Why the runs declined

The declining runs give reasons that match how the raters likely saw these posts:
- The Katrina post comes from a self-declared parody account ("memes & satire. Fictional character. Nothing is real"). Sonnet notices this and calls the post satire.
- The two GTA 6 posts read as joking or hype. Their claims are plausible given the leaked build and the unofficial ports, and no source shows them clearly false.

## Caveats

- Three tweets is a small, hand-picked set: the newest notes that were rated not helpful. A lower note rate here is good only if the arm keeps writing the notes that get rated helpful. The account has 4 such notes so far, too few to test that.
- The Claudes researched on 1 December, a few days after the notes were written.
