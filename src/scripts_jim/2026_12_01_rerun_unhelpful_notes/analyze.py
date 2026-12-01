# /// script
# dependencies = ["pandas", "statsmodels", "scipy"]
# ///
"""Tests whether any claude_x_* A/B test changes how often the Claude writes a
note on the three tweets whose notes X rated not helpful (GOO-900).

The outcome is 1 when the Claude saved a note. A logistic regression has the
tweet and all four tests as factors. A likelihood-ratio test per A/B test asks
whether that test matters at all, and Holm's method corrects for testing four
of them. Next to that, each arm's note rate with a Wilson interval shows how
large a difference is."""
import json
import pathlib
import sys

import pandas as pd
import statsmodels.formula.api as smf
from scipy import stats
from statsmodels.stats.multitest import multipletests
from statsmodels.stats.proportion import proportion_confint

HERE = pathlib.Path(__file__).parent
TESTS = ["claude_x_model", "claude_x_examples", "claude_x_taste", "claude_x_research_nudge"]

rows = [json.loads(line) for line in (HERE / "results.jsonl").read_text().splitlines() if line]
df = pd.DataFrame(rows)
print(f"{len(df)} runs; answers: {df.answer.value_counts().to_dict()}")
answered = df[df.answer != "none"].copy()
answered["wrote_note"] = (answered.answer == "note").astype(int)


def rate_table(by):
    g = answered.groupby(by).wrote_note.agg(["sum", "count"])
    low, high = proportion_confint(g["sum"], g["count"], method="wilson")
    g["rate"] = g["sum"] / g["count"]
    g["ci95"] = [f"{a:.0%} to {b:.0%}" for a, b in zip(low, high)]
    return g


print("\nNote rate per tweet\n", rate_table("tweet"))
for test in TESTS:
    print(f"\nNote rate per arm of {test}\n", rate_table(test))
    print(rate_table(["tweet", test]).rate.unstack().to_string(float_format=lambda x: f"{x:.0%}"))

formula = "wrote_note ~ C(tweet) + " + " + ".join(f"C({t})" for t in TESTS)
full = smf.logit(formula, answered).fit(disp=False, method="bfgs", maxiter=2000)
p_values = []
for test in TESTS:
    reduced = smf.logit(formula.replace(f" + C({test})", ""), answered).fit(disp=False, method="bfgs", maxiter=2000)
    lr = 2 * (full.llf - reduced.llf)
    dof = full.df_model - reduced.df_model
    p_values.append(stats.chi2.sf(lr, dof))
holm = multipletests(p_values, method="holm")[1]
print("\nLikelihood-ratio test per A/B test (tweet as a fixed effect)")
for test, p, ph in zip(TESTS, p_values, holm):
    print(f"  {test:26s} p = {p:.4f}   Holm-corrected p = {ph:.4f}")
print("\nOdds ratios against each test's first arm\n", full.params.apply(lambda x: f"{2.718281828**x:.2f}").to_string())

print("\nCost and minutes per arm of claude_x_model\n", df.groupby("claude_x_model")[["cost_usd", "minutes"]].mean().round(2))
