import { expect, mock, test } from "bun:test";

// Routing loads analytics, which needs the Supabase client.
void mock.module("./analytics", () => ({ capturePageview: () => {} }));
const { projectTitle, routeTitle, SITE_TITLE } = await import("./pageTitle");

test("each public list has its own title and the homepage keeps the site's", () => {
  expect(routeTitle({ view: "home", section: null })).toBe(SITE_TITLE);
  expect(routeTitle({ view: "allNotes" })).toBe("All notes · Common Notes");
  expect(routeTitle({ view: "notes", project: null, item: null, note: null })).toBe("Creators · Common Notes");
});

test("a creator's page is left to set its own title from the creator's name", () => {
  expect(routeTitle({ view: "notes", project: "zvi", item: null, note: null })).toBeNull();
  expect(projectTitle("Zvi Mowshowitz")).toBe("Notes on Zvi Mowshowitz · Common Notes");
});
