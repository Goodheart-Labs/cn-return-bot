import { RANKING_POLICY_TEST } from "../ab-testing/abTestsData";
import { pickVariantName } from "../ab-testing/abTests";

// One pick per run. A forced pick (CLI or replay) wins; otherwise sample by weight.
export function pickRankingPolicy(forced: string | undefined, rng: () => number = Math.random): string {
  return pickVariantName(RANKING_POLICY_TEST, forced, rng);
}

