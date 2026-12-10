import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { browser } from "#imports";
import { ensureContextMenus, WRITE_MENU_ID } from "./contextMenus";

// A fake menu registry. It starts empty, as Firefox's does after a restart,
// and it keeps its items between calls, as Chrome's does.
const items = new Map<string | number, unknown>();
const created: (string | number)[] = [];
const lastErrorDescriptor = Object.getOwnPropertyDescriptor(browser.runtime, "lastError");

beforeEach(() => {
  items.clear();
  created.length = 0;
  Object.defineProperty(browser.runtime, "lastError", { configurable: true, value: undefined });
  spyOn(browser.contextMenus, "update").mockImplementation(async (id, properties) => {
    if (!items.has(id)) throw new Error(`Cannot find menu item with id ${id}`);
    items.set(id, properties);
  });
  spyOn(browser.contextMenus, "create").mockImplementation((properties, callback) => {
    const id = properties.id!;
    if (items.has(id)) throw new Error(`Duplicate menu id ${id}`);
    items.set(id, properties);
    created.push(id);
    callback?.();
    return id;
  });
});

afterEach(() => {
  mock.restore();
  if (lastErrorDescriptor) Object.defineProperty(browser.runtime, "lastError", lastErrorDescriptor);
  else Reflect.deleteProperty(browser.runtime, "lastError");
});

test("a background start restores the missing writing and checking menus", async () => {
  await ensureContextMenus();
  expect(created).toHaveLength(4);
  expect(items.get(WRITE_MENU_ID)).toMatchObject({
    title: "Write a Common Note on this",
    contexts: ["selection"],
  });
});

test("another start preserves registered menus without creating duplicate ids", async () => {
  await ensureContextMenus();
  created.length = 0;
  await ensureContextMenus();
  expect(created).toEqual([]);
  expect(items.size).toBe(4);
});

test("a later start creates only the menu item that went missing", async () => {
  await ensureContextMenus();
  items.delete(WRITE_MENU_ID);
  created.length = 0;
  await ensureContextMenus();
  expect(created).toEqual([WRITE_MENU_ID]);
  expect(items.size).toBe(4);
});

test("registration errors reach the caller instead of leaving a silent missing menu", async () => {
  spyOn(browser.contextMenus, "create").mockImplementation((properties, callback) => {
    Object.defineProperty(browser.runtime, "lastError", { configurable: true, value: { message: "Menu registration failed" } });
    callback?.();
    return properties.id!;
  });
  await expect(ensureContextMenus()).rejects.toThrow("Menu registration failed");
});
