import { beforeEach, describe, expect, test } from "bun:test";
import { browser } from "#imports";
import { fakeBrowser } from "@webext-core/fake-browser";
import { DEFAULT_NOTE_DISPLAY, getNoteDisplay, getSettings, updateNoteDisplay, updateSettings } from "./settings";

const storedSync = async (key: string) => (await browser.storage.sync.get(key))[key];

beforeEach(() => fakeBrowser.reset());

describe("updateSettings", () => {
  test("stores only the keys the user changed, so later default changes still reach them", async () => {
    await updateSettings({ noteStyle: "classic" });
    await updateSettings({ saveVisits: { youtube: false } });
    expect(await storedSync("cn:settings")).toEqual({ noteStyle: "classic", saveVisits: { youtube: false } });
    const settings = await getSettings();
    expect(settings.noteStyle).toBe("classic");
    expect(settings.saveVisits).toEqual({ substack: true, youtube: false, lesswrong: true, eaforum: true });
  });

  test("a reader who said yes before the EA Forum was added is recorded there too", async () => {
    await updateSettings({ saveVisits: { substack: true, youtube: true, lesswrong: true } });
    expect((await getSettings()).saveVisits.eaforum).toBe(true);
  });

  test("a reader who said no before the EA Forum was added is not", async () => {
    await updateSettings({ saveVisits: { substack: false, youtube: false, lesswrong: false } });
    expect((await getSettings()).saveVisits.eaforum).toBe(false);
  });

  test("an EA Forum answer of its own wins over the other forum's", async () => {
    await updateSettings({ saveVisits: { lesswrong: true, eaforum: false } });
    expect((await getSettings()).saveVisits.eaforum).toBe(false);
  });

  test("a reader who agrees on today's welcome page is", async () => {
    await updateSettings({ saveVisits: { substack: true, youtube: true, lesswrong: true, eaforum: true } });
    expect((await getSettings()).saveVisits.eaforum).toBe(true);
  });
});

describe("note display", () => {
  test("helpful notes are open, notes needing ratings collapsed and unhelpful ones a dot by default, and voted-down ones hidden", async () => {
    expect(await getNoteDisplay()).toEqual({ helpful: "open", needs_ratings: "collapse", not_helpful: "dot", voted_down: "hide" });
  });

  test("a stored choice that no longer exists falls back to the default", async () => {
    await browser.storage.sync.set({ "cn:noteDisplay": { helpful: "show", needs_ratings: "faint", not_helpful: "hide" } });
    expect(await getNoteDisplay()).toEqual({ helpful: "open", needs_ratings: "collapse", not_helpful: "hide", voted_down: "hide" });
  });

  test("a change stores only the status it names", async () => {
    await updateNoteDisplay({ not_helpful: "hide" });
    expect(await storedSync("cn:noteDisplay")).toEqual({ not_helpful: "hide" });
    expect(await getNoteDisplay()).toEqual({ ...DEFAULT_NOTE_DISPLAY, not_helpful: "hide" });
  });
});
