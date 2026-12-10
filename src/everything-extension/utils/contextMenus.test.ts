import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { browser } from "#imports";
import { createContextMenus, WRITE_MENU_ID } from "./contextMenus";

// A fake menu registry that refuses a duplicate id, as the browsers do.
const items = new Map<string | number, unknown>();
const lastErrorDescriptor = Object.getOwnPropertyDescriptor(browser.runtime, "lastError");

beforeEach(() => {
  items.clear();
  Object.defineProperty(browser.runtime, "lastError", { configurable: true, value: undefined });
  spyOn(browser.contextMenus, "removeAll").mockImplementation(async () => items.clear());
  spyOn(browser.contextMenus, "create").mockImplementation((properties, callback) => {
    const id = properties.id!;
    if (items.has(id)) throw new Error(`Duplicate menu id ${id}`);
    items.set(id, properties);
    callback?.();
    return id;
  });
});

afterEach(() => {
  mock.restore();
  if (lastErrorDescriptor) Object.defineProperty(browser.runtime, "lastError", lastErrorDescriptor);
  else Reflect.deleteProperty(browser.runtime, "lastError");
});

test("the writing and checking menus are created", async () => {
  await createContextMenus();
  expect(items.size).toBe(4);
  expect(items.get(WRITE_MENU_ID)).toMatchObject({
    title: "Write a Common Note on this",
    contexts: ["selection"],
  });
});

test("creating the menus again replaces them and drops an item no longer listed", async () => {
  items.set("cn-old-menu", {});
  await createContextMenus();
  await createContextMenus();
  expect(items.size).toBe(4);
  expect(items.has("cn-old-menu")).toBe(false);
});

test("a failed registration reaches the caller", async () => {
  spyOn(browser.contextMenus, "create").mockImplementation((properties, callback) => {
    Object.defineProperty(browser.runtime, "lastError", { configurable: true, value: { message: "Menu registration failed" } });
    callback?.();
    return properties.id!;
  });
  await expect(createContextMenus()).rejects.toThrow("Menu registration failed");
});
