import { describe, expect, test } from "bun:test";
import { runABTests, withForcedPicks, resolvePicks, pickVariantName, cnPostPicks, backgroundNoteRefusal } from "./abTests";
import { AB_TESTS, CLAUDE_CN_TASTE_TEST, PANGRAM_NOTE_TEST } from "./abTestsData";

// Every draw below pins the bot. A run that draws claude-code skips every test
// that only the pipeline bot runs, so an unpinned draw would fail a third of
// the time.
import { buildAbTestSlots, matchesAbFilters } from "../../dashboard-shared/abFilters";

describe("retired and standalone A/B picks", () => {
  test("the Common Notes taste test is closed on examples_only", () => {
    for (const draw of [0, 0.5, 0.999]) {
      expect(pickVariantName(CLAUDE_CN_TASTE_TEST, undefined, () => draw)).toBe("examples_only");
    }
  });

  test("a Common Notes post keeps its background arm, and the posts split about in half", () => {
    const arms = Array.from({ length: 2000 }, (_, i) => cnPostPicks(`item-${i}`).claude_cn_background);
    expect(arms).toEqual(Array.from({ length: 2000 }, (_, i) => cnPostPicks(`item-${i}`).claude_cn_background));
    const on = arms.filter((arm) => arm === "on").length;
    expect(on).toBeGreaterThan(900);
    expect(on).toBeLessThan(1100);
    expect(cnPostPicks("item-1").claude_cn_taste).toBe("examples_only");
  });

  test("a background note is posted only in the arm on, and at most twice on a post", () => {
    const ids = Array.from({ length: 50 }, (_, i) => `item-${i}`);
    const on = ids.find((id) => cnPostPicks(id).claude_cn_background === "on")!;
    const off = ids.find((id) => cnPostPicks(id).claude_cn_background === "off")!;
    expect(backgroundNoteRefusal(on, 0)).toBeNull();
    expect(backgroundNoteRefusal(on, 1)).toBeNull();
    expect(backgroundNoteRefusal(on, 2)).toContain("already has 2");
    expect(backgroundNoteRefusal(off, 0)).toContain("not in the background notes test");
  });

  test("ordinary runs neither sample nor backfill a Pangram note label", () => {
    const { picks, config } = withForcedPicks({ bot: "simple-bot" }, () => runABTests(AB_TESTS));
    expect(picks.pangram_note).toBeUndefined();
    expect(resolvePicks(picks).pangram_note).toBeUndefined();
    expect(resolvePicks(null).pangram_note).toBeUndefined();
    expect(picks.simple_bot_anti_pedantic).toBeUndefined();
    expect(config).not.toHaveProperty("search_anti_pedantic");
  });

  for (const variant of ["plain", "fp_context"]) {
    test(`Pangram's standalone picker still supports ${variant}`, () => {
      expect(withForcedPicks({ pangram_note: variant }, () => pickVariantName(PANGRAM_NOTE_TEST)))
        .toBe(variant);
    });
  }

  for (const variant of ["off", "on"]) {
    test(`forcing retired anti-pedantic ${variant} fails explicitly`, () => {
      expect(() => withForcedPicks(
        { bot: "simple-bot", simple_bot_anti_pedantic: variant },
        () => runABTests(AB_TESTS),
      )).toThrow('A/B test "simple_bot_anti_pedantic" is retired');
    });
  }

  test("historical labels remain readable and filterable", () => {
    const historical = { pangram_note: "fp_context", simple_bot_anti_pedantic: "off" };
    const picks = resolvePicks(historical);
    expect(picks).toMatchObject(historical);
    expect(matchesAbFilters(picks, historical)).toBe(true);
    const slots = buildAbTestSlots([{ picks }], AB_TESTS);
    for (const [name, variant] of Object.entries(historical)) {
      expect(slots.find(slot => slot.name === name)?.variants).toContain(variant);
    }
  });
});

describe("retired timing tests", () => {
  test("new runs have no timing flag or pick", () => {
    const { config, picks } = withForcedPicks({ bot: "simple-bot" }, () => runABTests(AB_TESTS));
    expect(config).not.toHaveProperty("time_travel_prompt");
    expect(config).not.toHaveProperty("timing_context");
    expect(picks.timing_treatment).toBeUndefined();
    expect(resolvePicks(null).timing_treatment).toBeUndefined();
  });

  test("forcing either retired test fails explicitly, but historical picks survive", () => {
    const historical = [
      ["time_travel_prompt", "on"], ["time_travel_prompt", "off"],
      ["timing_treatment", "off"], ["timing_treatment", "instruction"], ["timing_treatment", "context"],
    ] as const;
    for (const [name, variant] of historical) {
      expect(() => withForcedPicks({ bot: "simple-bot", [name]: variant }, () => runABTests(AB_TESTS)))
        .toThrow("Timing A/B tests are retired");
      expect(resolvePicks({ [name]: variant })[name]).toBe(variant);
    }
  });
});

describe("retired correction extractor", () => {
  test("new runs have no extractor flag or synthetic off label", () => {
    const { config, picks } = withForcedPicks({ bot: "simple-bot" }, () => runABTests(AB_TESTS));
    expect(config).not.toHaveProperty("correction_extraction");
    expect(config).not.toHaveProperty("correction_extraction_model");
    expect(resolvePicks(picks).simple_bot_correction_extraction).toBeUndefined();
  });

  test("old arms remain readable but cannot be forced", () => {
    for (const variant of ["off", "gemini3flash", "sonnet5"]) {
      const historical = { simple_bot_correction_extraction: variant };
      expect(resolvePicks(historical)).toMatchObject(historical);
      expect(matchesAbFilters(resolvePicks(historical), historical)).toBe(true);
      expect(() => withForcedPicks(historical, () => runABTests(AB_TESTS)))
        .toThrow('A/B test "simple_bot_correction_extraction" is retired');
    }
  });
});

describe("forced picks", () => {
  test("unknown tests and variants fail before starting work", () => {
    const invalidPicks: Record<string, string>[] = [
      { typo: "on" },
      { media_description: "typo" },
      { media_description: "" },
      { pangram_note: "typo" },
      { misinfo_concede_shape: "typo" },
    ];
    for (const picks of invalidPicks) {
      let started = false;
      expect(() => withForcedPicks(picks, () => { started = true; })).toThrow();
      expect(started).toBe(false);
    }
  });

  test("Common Notes can still force its fixed and zero-weight arms", () => {
    const forced = {
      bot: "simple-bot", search_cascade: "precheck", note_prefilter: "off", commonnotes_pipeline: "on",
      simple_bot_search: "sonnet5-native", simple_bot_writer: "sonnet5",
      simple_bot_verifier: "gemini-flash", verifier_citations: "on", verifier_claim_based: "classic",
    };
    const { picks, config } = withForcedPicks(forced, () => runABTests(AB_TESTS));
    expect(picks).toMatchObject(forced);
    expect(config).toMatchObject({
      note_prefilter: false, commonnotes_pipeline: true,
      verifier_citations: true, verifier_claim_based: false,
    });
  });

  test("the cascade arm skips the note-needed prefilter and the precheck arm keeps it", () => {
    const cascading = withForcedPicks({ bot: "simple-bot", search_cascade: "cascading" }, () => runABTests(AB_TESTS));
    expect(cascading.config).toMatchObject({ search_cascade: true, note_prefilter: false });
    expect(cascading.picks.note_prefilter).toBeUndefined();
    const precheck = withForcedPicks({ bot: "simple-bot", search_cascade: "precheck" }, () => runABTests(AB_TESTS));
    expect(precheck.config).toMatchObject({ search_cascade: false, note_prefilter: true });
  });

  test("the threshold test splits X posts on the cascade 50/50 and leaves Common Notes at the default", () => {
    const test = AB_TESTS.find((t) => t.name === "cascade_threshold")!;
    expect(test.variants.map((v) => [v.variant.name, v.weight])).toEqual([["0.8", 50], ["0.9", 50]]);
    const post = withForcedPicks({ bot: "simple-bot", search_cascade: "cascading", commonnotes_pipeline: "off", cascade_threshold: "0.8" }, () => runABTests(AB_TESTS));
    expect(post.config.cascade_note_at_or_above).toBe(0.8);
    const claim = withForcedPicks({ bot: "simple-bot", search_cascade: "cascading", commonnotes_pipeline: "on" }, () => runABTests(AB_TESTS));
    expect(claim.picks.cascade_threshold).toBeUndefined();
  });

  test("the second round is live on 20% of X posts and never on Common Notes", () => {
    const test = AB_TESTS.find((t) => t.name === "second_round")!;
    expect(test.variants.map((v) => [v.variant.name, v.weight])).toEqual([["off", 80], ["on", 20]]);
    const claim = withForcedPicks({ bot: "simple-bot", commonnotes_pipeline: "on" }, () => runABTests(AB_TESTS));
    expect(claim.picks.second_round).toBeUndefined();
  });

  test("every post takes the cascade and none the precheck (GOO-698)", () => {
    const test = AB_TESTS.find((t) => t.name === "search_cascade")!;
    expect(test.variants.map((v) => [v.variant.name, v.weight])).toEqual([["cascading", 100], ["precheck", 0]]);
  });

  test("a valid topic-only override does not fire on ordinary posts", () => {
    const { picks } = withForcedPicks({ bot: "simple-bot", misinfo_concede_shape: "on" }, () => runABTests(AB_TESTS));
    expect(picks.misinfo_concede_shape).toBeUndefined();
  });
});

describe("writer_last_check test", () => {
  test("forced on sets writer_last_check on the config", () => {
    const { config, picks } = withForcedPicks(
      { bot: "simple-bot", writer_last_check: "on" },
      () => runABTests(AB_TESTS),
    );
    expect(picks.writer_last_check).toBe("on");
    expect(config.writer_last_check).toBe(true);
  });

  test("forced off leaves writer_last_check false", () => {
    const { config, picks } = withForcedPicks(
      { bot: "simple-bot", writer_last_check: "off" },
      () => runABTests(AB_TESTS),
    );
    expect(picks.writer_last_check).toBe("off");
    expect(config.writer_last_check).toBe(false);
  });

  test("a simple-bot run never samples it live", () => {
    const { picks } = withForcedPicks({ bot: "simple-bot" }, () => runABTests(AB_TESTS));
    expect(picks.writer_last_check).toBeUndefined();
  });

  test("resolvePicks leaves it unset on old rows, since it has prerequisites", () => {
    expect(resolvePicks({ bot: "simple-bot" }).writer_last_check).toBeUndefined();
  });

  test("historical picks still resolve", () => {
    for (const variant of ["off", "on"]) {
      expect(resolvePicks({ writer_last_check: variant }).writer_last_check).toBe(variant);
    }
  });
});

describe("materiality_treatment test", () => {
  test("forced judge_gate turns the gate on and leaves the writer alone", () => {
    const { config, picks } = withForcedPicks(
      { bot: "simple-bot", materiality_treatment: "judge_gate" },
      () => runABTests(AB_TESTS),
    );
    expect(picks.materiality_treatment).toBe("judge_gate");
    expect(config.materiality_gate_threshold).toBe(0.5);
    expect(config.writer_central_claim).toBe(false);
  });

  test("forced writer_central changes the writer and leaves the gate off", () => {
    const { config, picks } = withForcedPicks(
      { bot: "simple-bot", materiality_treatment: "writer_central" },
      () => runABTests(AB_TESTS),
    );
    expect(picks.materiality_treatment).toBe("writer_central");
    expect(config.materiality_gate_threshold).toBeUndefined();
    expect(config.writer_central_claim).toBe(true);
  });

  test("a simple-bot run records a pick without backfilling old rows", () => {
    const { picks } = withForcedPicks({ bot: "simple-bot" }, () => runABTests(AB_TESTS));
    expect(picks.materiality_treatment).toMatch(/^(judge_gate|writer_central)$/);
    expect(resolvePicks({ bot: "simple-bot" }).materiality_treatment).toBeUndefined();
  });
});
