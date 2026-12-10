# The old X notewriter (deprecated)

The X notewriter now lives in its own private repository,
https://github.com/Goodheart-Labs/wsdm-notewriter, and production runs from
there since 2026-12-07 (GOO-928). Its feed watcher runs on the services box,
and its runner for the account's tweets runs on the devbox. Every change made
here until then was ported to that repository first.

This folder is the old copy, kept here for reference only. Nothing in it runs.
It is also not compiled, linted or tested: `tsconfig.json` excludes
`deprecated/`, knip only looks at `src/`, and `bunfig.toml` tells `bun test` to
skip it. Many of its imports point at files that are no longer in `src/`, or at
functions that were cut out of the files that stayed there. So it would not
compile even if you tried.

New X notewriter work goes into wsdm-notewriter, never here.

## What is in it

Each file keeps the path it had under the repository root, so
`deprecated/x-notewriter/src/x-watch/main.ts` was `src/x-watch/main.ts`.

- `src/x-watch/` is the feed watcher of the WSDM Cup account, the daemon
  `cn-x-watch`. It walked the account's feed, handed the best posts to Claude,
  submitted Claude's notes and deleted notes by the delete rules.
- `src/x-notes/` is the writer of the first account, `stilt`, with its Pangram
  pass. It was dormant, because X paused that account on 2026-11-25.
- `src/feed-views/` is the dormant feed daemon `cn-feed-views` of the first
  account. It recorded the views of the posts in X's feeds and ran the first
  account's writer after every walk.
- `src/claude-notes/` holds the Claude runner's two X jobs: `jobs/tweet.ts`
  writes a note on a tweet and `jobs/pangram.ts` judges a Pangram post. Next
  to them are the X account's share of the Claude plan (`xShare.ts`), which
  runner takes which account's tweets (`tweetRunner.ts`), the A/B arms of the
  tweet prompt (`tweetArms.ts`), the reads and writes on a tweet's
  `pipeline_runs` row (`xTweets.ts`) and the builder of the missed examples
  (`missedExamples.ts`).
- `src/production/runPipeline.ts` is the old X run of the first account, which
  GitHub Actions ran every 30 minutes until GOO-865.
- `src/pipeline/` holds the parts of the note pipeline that only the X run
  used: picking and fetching the feed (`orchestration/generateCandidates.ts`),
  how many tweets to check (`orchestration/computeMaxPosts.ts`), handing a
  tweet to Claude (`orchestration/claudeTweets.ts`), the claim-check service's
  tweet route (`orchestration/runTweetCheck.ts`), the misinfo topic curation of
  the feed (`misinfo-monitoring/` and `prompts/misinfo-monitoring/`), the
  Pangram client and note (`pangram-monitoring/`), the views threshold
  (`utils/viewsThreshold.ts`) and the sync of the A/B tests to `x_ab_tests`
  (`ab-testing/syncAbTests.ts`).
- `src/pipeline/` also holds what the X run used to choose and submit its
  notes, moved here on 2026-12-10 (GOO-941): the submission of the run's
  candidates and its note queue (`orchestration/submitCandidates.ts`,
  `orchestration/noteQueue.ts`), the guessed writing limit
  (`orchestration/writingLimit.ts`), the capacity window
  (`capacity/window.ts`), the retries of failed tweets
  (`orchestration/retryableFailures.ts`), the tweet sorting
  (`orchestration/utils/tweetSorting.ts`), the note rater with its bar and
  calibration (`score/`, `prompts/noteRater.ts`), the ranking
  (`ranking/`), and the velocity and views-to-come scores (`utils/`).
  `src/scripts/` holds the scripts that refit the rater, backfilled and
  replayed the ranking decisions, and minted the writing-limit probe's key.
  `src/scripts_rob/2026_07_20_velocity_floor_sim/` is Rob's simulation of the
  X run's velocity floor.
- Also moved on 2026-12-10, because nothing outside the X run used them:
  the agent note writer's two X bots (`src/bots/agentBots.ts`) with the input
  they built for a tweet (`src/pipeline/input/claudeTweetInput.ts`) and their
  examples (`docs/x-note-examples.md`); the X replay tools
  `src/local/tryoutNotes.ts` and `src/local/seedReplayFromDb.ts`; and the X
  analysis scripts `src/scripts/analyzeResponseTime.ts`,
  `botActivityCheck.ts`, `botBreakdown.ts`, `buildCalibrationSample.ts`,
  `unknownBotProbe.ts` and `src/reports/generateMainReport.ts`.
- `src/api/` holds the call that deletes a note on X (`deleteNote.ts`) and the
  formatting of X's errors (`describeXError.ts`).
- `ops/` holds the unit files of `cn-x-watch` and `cn-feed-views`.
- `docs/` holds the examples of the Pangram judge, the missed examples of
  the tweet prompt and the agent bots' tweet examples.

## What was cut out of the files that stayed

Some files in `src/` served both the X notewriter and Common Notes. They stayed
where they are and lost their X parts. Git history has every removed line: run
`git log -p` on the file, or look at the commits of GOO-928.

- The Claude runner (`src/claude-notes/runner/`) no longer runs the tweet and
  Pangram jobs. A runner whose environment still sets `CN_X_TWEETS` stops at
  start.
- `src/claude-notes/prompts.ts` lost the tweet prompt and the Pangram prompt.
  On 2026-12-10 it also lost the tweet task and the tweet input section, when
  the agent note writer in `src/agent-notes/` lost its tweet mode (the command
  `agent-notes tweet` and the tools `submit_x_note` and `x_no_note`).
- `src/claude-notes/cli.ts` lost the commands `x-note`, `x-no-note` and
  `x-missed-examples`.
- `src/claude-notes/usageShare.ts` lost the estimate of each tag's share of
  the plan. Its run tags stayed, the X ones included, because the database
  holds runs that carry them.
- The claim-check service (`src/service/`) lost the routes `/check-tweet` and
  `/tweet-input`, which only the X notewriter called.
- `src/api/supabaseClient.ts` lost the sweep of stuck X runs and the methods
  that handed a tweet to Claude and counted the open ones.
- `src/api/fetchEligiblePosts.ts` lost the reads of X's eligible-posts feed.
  The `Post` type and the parsing stayed.
- `xNoteProblems` and `X_NOTE_MAX_CHARS` moved from `xTweets.ts` to
  `src/pipeline/utils/noteLength.ts`, and were deleted on 2026-12-10 with the
  agent note writer's tweet mode.
- The bot A/B test lost its arms `gpt61terra-agent` and `sonnet55-agent` on
  2026-12-10.
- The functions that only the X run called were deleted from the note queue,
  the submit order, the capacity window, the ranking, the tweet log and a few
  other files in `src/pipeline/`.
- The autodeploy of the services box (`ops/autodeploy.sh`) no longer restarts
  `cn-x-watch`, and the package scripts `cn-x-watch`, `cn-feed-views`,
  `x-watch-test-notes` and `x-watch-allow-test-notes` are gone.

## The database

Both repositories use the same Supabase database. Its schema, including the X
tables such as `pipeline_runs`, `notes`, `tweets`, `x_watch_feed_views` and
`pangram_feed_scores`, and every migration of them, still lives in
cn-return-bot's `migrations/`. A change to the X tables is still a migration
in cn-return-bot.
