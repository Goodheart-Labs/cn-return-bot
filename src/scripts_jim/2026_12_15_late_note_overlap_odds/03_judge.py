# /// script
# requires-python = ">=3.11"
# dependencies = ["polars>=1.0"]
# ///
"""Ask Claude Haiku at high effort, through `claude -p`, whether the second note on a post
says substantially the same thing as the first. Results go to a JSONL file, one line per
pair, and a rerun skips the pairs already judged."""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import polars as pl

DATA_DIR = Path.home() / "dev/data/goo-973"
# A run names its input and output by a prefix: "judge" reads judge_sample.parquet and writes
# judge_verdicts.jsonl. Every input row needs tweetId, summary_a and summary_b.
RUN_PREFIX = sys.argv[1] if len(sys.argv) > 1 else "judge"
SAMPLE_FILE = DATA_DIR / f"{RUN_PREFIX}_sample.parquet"
OUT_FILE = DATA_DIR / f"{RUN_PREFIX}_verdicts.jsonl"
PAIRS_PER_CALL = 20
PARALLEL_CALLS = 16
CALL_TIMEOUT_SECONDS = 600

SYSTEM_PROMPT = """You compare pairs of Community Notes written on the same X post. Note A was written first, note B later.
For each pair, decide whether B says substantially the same thing as A: the same correction or the same key missing context, so that a reader who already saw A would learn nothing important from B.
Answer with JSON only, no other text: {"<pair id>": "same" or "different", ...} with every pair id."""


def build_prompt(batch: list[dict]) -> str:
    blocks = [f"Pair {row['tweetId']}\nA: {row['summary_a']}\nB: {row['summary_b']}" for row in batch]
    return "\n\n".join(blocks)


def parse_answer(text: str) -> dict[str, str]:
    start, end = text.index("{"), text.rindex("}") + 1
    return json.loads(text[start:end])


def judge_batch(batch: list[dict]) -> list[dict]:
    completed = subprocess.run(
        [
            "claude", "-p", "--model", "haiku", "--effort", "high", "--tools", "",
            "--strict-mcp-config", "--no-session-persistence", "--output-format", "json",
            "--system-prompt", SYSTEM_PROMPT,
        ],
        input=build_prompt(batch),
        capture_output=True,
        text=True,
        timeout=CALL_TIMEOUT_SECONDS,
        check=True,
    )
    envelope = json.loads(completed.stdout)
    verdicts = parse_answer(envelope["result"])
    cost_per_pair = envelope.get("total_cost_usd", 0) / len(batch)
    return [
        {"tweetId": row["tweetId"], "verdict": verdicts.get(row["tweetId"]), "cost_usd": cost_per_pair, "model": "haiku"}
        for row in batch
    ]


def main() -> None:
    done = set()
    if OUT_FILE.exists():
        done = {json.loads(line)["tweetId"] for line in OUT_FILE.read_text().splitlines() if line.strip()}
    rows = [r for r in pl.read_parquet(SAMPLE_FILE).to_dicts() if r["tweetId"] not in done]
    batches = [rows[i : i + PAIRS_PER_CALL] for i in range(0, len(rows), PAIRS_PER_CALL)]
    print(f"{len(rows)} pairs in {len(batches)} calls", file=sys.stderr)
    with ThreadPoolExecutor(PARALLEL_CALLS) as pool, OUT_FILE.open("a") as out:
        for results in pool.map(judge_batch, batches):
            for result in results:
                out.write(json.dumps(result) + "\n")
            out.flush()
            print(".", end="", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
