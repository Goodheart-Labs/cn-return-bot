import { expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { youtubeMenuSite } from "./youtubeMenuRows";

function menuOrder(current: boolean) {
  const { document } = parseHTML(`<div role="menu">
    <button>Add to queue</button><button>Save to Watch later</button><button>Report</button>
  </div>`);
  const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
  const group = document.createElement("div");
  group.innerHTML = "<button>Check this video</button><button>Check this youtuber's new videos</button>";
  youtubeMenuSite(() => {}).mount(group, menu, {
    page: { url: "https://www.youtube.com/watch?v=jNQXAC9IVRw", title: "Me at the zoo", noun: "video", current },
    creator: async () => null,
  });
  return [...menu.querySelectorAll("button")].map((button) => button.textContent);
}

test("a video card keeps all of YouTube's actions ahead of Common Notes", () => {
  expect(menuOrder(false)).toEqual(["Add to queue", "Save to Watch later", "Report", "Check this video", "Check this youtuber's new videos"]);
});

test("the menu under the playing video still starts with Common Notes", () => {
  expect(menuOrder(true)[0]).toBe("Check this video");
});
