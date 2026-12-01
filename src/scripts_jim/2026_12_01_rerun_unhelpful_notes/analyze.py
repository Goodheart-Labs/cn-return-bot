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

# The control. An arm that writes fewer notes on every tweet also writes fewer
# on these three. So the same model is fitted on the reruns together with every
# WSDM tweet the note writer answered in production (production.jsonl), and an
# interaction term asks whether a test's effect on these tweets differs from
# its effect on production tweets in general. The effects are compared as odds
# ratios, the scale of the logistic regression.
production = pd.DataFrame([json.loads(line) for line in (HERE / "production.jsonl").read_text().splitlines() if line])
production["tweet"] = "production"
production["wrote_note"] = (production.answer == "note").astype(int)
production["rerun"] = 0
answered["rerun"] = 1
both = pd.concat([answered, production], ignore_index=True)
print(f"\nProduction control: {len(production)} answered WSDM tweets since {production.created_at.min()[:10]}")
for test in TESTS:
    print(f"  {test}: " + ", ".join(f"{arm} {g.wrote_note.mean():.0%} of {len(g)}" for arm, g in production.groupby(test)))

base = "wrote_note ~ C(tweet) + " + " + ".join(f"C({t})" for t in TESTS)
fits = {}
print("\nDoes the test's effect on the three unhelpful tweets differ from its effect in production?")
interaction_p = []
for test in TESTS:
    with_interaction = smf.logit(f"{base} + rerun:C({test})", both).fit(disp=False, method="bfgs", maxiter=4000)
    without = smf.logit(base, both).fit(disp=False, method="bfgs", maxiter=4000)
    lr = 2 * (with_interaction.llf - without.llf)
    interaction_p.append(stats.chi2.sf(lr, with_interaction.df_model - without.df_model))
    fits[test] = with_interaction
for test, p, ph in zip(TESTS, interaction_p, multipletests(interaction_p, method="holm")[1]):
    print(f"  {test:26s} p = {p:.4f}   Holm-corrected p = {ph:.4f}")


def odds_ratios(frame, test):
    fit = smf.logit(f"wrote_note ~ C(tweet) + " + " + ".join(f"C({t})" for t in TESTS), frame).fit(disp=False, method="bfgs", maxiter=4000)
    return {k.split("T.")[1].rstrip("]"): round(2.718281828 ** v, 2) for k, v in fit.params.items() if k.startswith(f"C({test})")}


print("\nOdds ratio of each arm against the test's first arm: rerun | production")
for test in TESTS:
    print(f"  {test}: {odds_ratios(answered, test)} | {odds_ratios(production, test)}")

print("\nRerun note rate by model and taste\n", answered.pivot_table(index="claude_x_model", columns="claude_x_taste", values="wrote_note", aggfunc="mean").round(2))
