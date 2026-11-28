import { expect, test } from "bun:test";
import { FAILED_PASSES_BEFORE_ALERT, tidyRunner } from "./tidySteps";

const fails = async () => {
  throw new Error("statement timeout");
};

test("a failing step does not stop the steps after it", async () => {
  const ran: string[] = [];
  const runTidy = tidyRunner(async () => {}, () => {});
  await runTidy([
    { name: "first", run: async () => void ran.push("first") },
    { name: "broken", run: fails },
    { name: "last", run: async () => void ran.push("last") },
  ]);
  expect(ran).toEqual(["first", "last"]);
});

test("Slack is told once, when a step has failed three passes in a row, without the error's text", async () => {
  const alerts: string[] = [];
  const runTidy = tidyRunner(async (text) => void alerts.push(text), () => {});
  const steps = [{ name: "reader demand", run: fails }, { name: "retries", run: async () => {} }];
  for (let pass = 1; pass < FAILED_PASSES_BEFORE_ALERT; pass++) await runTidy(steps);
  expect(alerts).toEqual([]);
  await runTidy(steps);
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toContain("reader demand");
  expect(alerts[0]).not.toContain("retries");
  expect(alerts[0]).not.toContain("statement timeout");
  await runTidy(steps);
  expect(alerts).toHaveLength(1);
});

test("a pass that works starts the count again", async () => {
  const alerts: string[] = [];
  const runTidy = tidyRunner(async (text) => void alerts.push(text), () => {});
  let broken = true;
  const steps = [{ name: "flaky", run: async () => (broken ? fails() : undefined) }];
  await runTidy(steps);
  await runTidy(steps);
  broken = false;
  await runTidy(steps);
  broken = true;
  await runTidy(steps);
  await runTidy(steps);
  expect(alerts).toEqual([]);
});

test("a refused alert is logged, does not throw, and is sent again on the next pass", async () => {
  const lines: string[] = [];
  const alerts: string[] = [];
  let slackUp = false;
  const runTidy = tidyRunner(async (text) => (slackUp ? void alerts.push(text) : fails()), (line) => void lines.push(line));
  const steps = [{ name: "broken", run: fails }];
  for (let pass = 0; pass < FAILED_PASSES_BEFORE_ALERT; pass++) await runTidy(steps);
  expect(lines.at(-1)).toContain("could not tell Slack");
  slackUp = true;
  await runTidy(steps);
  await runTidy(steps);
  expect(alerts).toHaveLength(1);
});
