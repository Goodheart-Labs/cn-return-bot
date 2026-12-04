import { afterEach, describe, expect, test } from "bun:test";
import { tweetJob } from "./tweet";

describe("the tweet job on a host without the image screen", () => {
  const login = process.env.ARACHNID_SHIELD_USERNAME;
  afterEach(() => {
    if (login === undefined) delete process.env.ARACHNID_SHIELD_USERNAME;
    else process.env.ARACHNID_SHIELD_USERNAME = login;
  });

  // X's contest feeds are not filtered for adult or graphic media. Without
  // the Arachnid Shield login the job must take nothing, not even read the
  // waiting tweets: this test has no database, so a job that still looked for
  // work would throw here.
  test("takes no tweet", async () => {
    delete process.env.ARACHNID_SHIELD_USERNAME;
    expect(await tweetJob.waiting(6)).toEqual([]);
  });
});
