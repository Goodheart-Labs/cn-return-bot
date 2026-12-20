# Late look-alike notes on X (GOO-973)

Question: when a post already has a Community Note and a second note arrives hours later saying
roughly the same thing, how likely is the second note to become helpful? This decides whether the
WSDM notewriter should skip such notes before submitting.

Results page: https://claude.ai/artifact/FitK4U4NLYB7c92r1W4PHf (source: `page.html`, numbers: `results.json`).

## Answer

Do not build the skip rule. A late look-alike second note became helpful 8.7% of the time (3 hours
or more after the first note, all writers), more than a late note that says something different
(5.6%) and more than the WSDM account's own average (5.5%). Only after about 12 hours does a
look-alike fall behind a first note written on a post of the same age. The rule would have skipped
31% of the WSDM account's notes, and those notes are worth about 95% of an average slot. No source
lists a post's notes at submit time: fxtwitter shows only the displayed helpful note, and X's data
download lags about three days. Together they see about a quarter of the cases.

## Steps

All scripts run from the repository root with `uv run <script>`. Data lives in `~/dev/data/goo-973/`.

1. `01_extract.py` reads the misleading notes created 2026-03-01 to 2026-11-23 and their status
   from X's data download of 2026-12-11.
2. `02_pairs.py` pairs the first and second note on each post and samples 600 pairs per time gap.
3. `03_judge.py [prefix]` asks Claude Haiku at high effort, through `claude -p`, whether the two
   notes say the same thing (20 pairs per call). It cost $2.59 of API-equivalent usage.
4. `04_wsdm_notes.py` reads the WSDM account's notes from Supabase and the other notes on their posts.
5. `05_wsdm_pairs.py` pairs each WSDM note with the oldest earlier note on its post; then
   `03_judge.py wsdm` judges those pairs.
6. `06_analyze.py` writes `results.json`.
