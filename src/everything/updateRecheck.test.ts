import { beforeEach, expect, mock, test } from "bun:test";
import { dbMock, dbState, resetDbState } from "./dbMock";

mock.module("./db", dbMock);
const { queueUpdateRechecks, updateRecheckSettings } = await import("./updateRecheck");

const page = (n: number) => ({ id: `item-${n}`, url: `https://example.com/p/${n}`, readers: 10 - n });
const ids = (name: string) => (dbState.calls[name] ?? []).map(([id]) => id);

beforeEach(resetDbState);

test("a post is marked, put back in the queue and listed as requested", async () => {
  dbState.updateRecheckPages = [page(1)];
  expect(await queueUpdateRechecks(updateRecheckSettings({}))).toBe(1);
  expect(ids("markUpdateRecheck")).toEqual(["item-1"]);
  expect(ids("requeueItem")).toEqual(["item-1"]);
  expect(ids("markItemRequested")).toEqual(["item-1"]);
});

test("the daily cap counts the posts taken in the last 24 hours", async () => {
  dbState.updateRecheckPages = [page(1), page(2), page(3), page(4), page(5), page(6)];
  dbState.updateRechecksToday = 3;
  expect(await queueUpdateRechecks(updateRecheckSettings({}))).toBe(2);
  expect(ids("requeueItem")).toEqual(["item-1", "item-2"]);
  resetDbState();
  dbState.updateRecheckPages = [page(1)];
  dbState.updateRechecksToday = 5;
  expect(await queueUpdateRechecks(updateRecheckSettings({}))).toBe(0);
  expect(dbState.calls.fetchUpdateRecheckPages).toBeUndefined();
});

test("a cap of 0 switches the rule off without asking the database", async () => {
  dbState.updateRecheckPages = [page(1)];
  expect(await queueUpdateRechecks(updateRecheckSettings({ EVERYTHING_UPDATE_RECHECK_DAILY_CAP: "0" }))).toBe(0);
  expect(dbState.calls.countUpdateRechecksSince).toBeUndefined();
});

test("a post another pass already marked is left alone", async () => {
  dbState.updateRecheckPages = [page(1)];
  dbState.markUpdateRecheckWorks = false;
  expect(await queueUpdateRechecks(updateRecheckSettings({}))).toBe(0);
  expect(dbState.calls.requeueItem).toBeUndefined();
});

test("the bars come from the environment, with defaults", () => {
  expect(updateRecheckSettings({})).toEqual({ readers: 3, days: 14, dailyCap: 5 });
  expect(updateRecheckSettings({ EVERYTHING_UPDATE_RECHECK_READERS: "4", EVERYTHING_UPDATE_RECHECK_DAYS: "7", EVERYTHING_UPDATE_RECHECK_DAILY_CAP: "2" })).toEqual({
    readers: 4,
    days: 7,
    dailyCap: 2,
  });
});
