import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import * as quota from "../api/fetchWritingQuota";
import * as api from "../api/submitNote";
import type { SupabaseLogger } from "../api/supabaseClient";
import { joinNoteWithSources } from "../pipeline/utils/noteLength";
import { createSignalSubmitter } from "./submission";
import type { Conversation } from "./store";

const ROOMY_QUOTA = { daily_writing_limit: 15, notes_written_in_past_24_hours: 10, remaining_quota: 5, can_write_notes: true };

function conversationFixture(): Conversation {
  const draft = {
    text: "This happened  in 2017.", sources: ["https://example.org/z-record", "https://example.org/a-record"],
    version: 3, shownAt: 1_000,
  };
  return {
    id: 4, tweetId: "1234567890123456789", status: "submitting", nextVersion: 4, draft,
    inspection: {
      tweetId: "1234567890123456789", access: "readable", eligibility: "unconfirmed", detail: "Readable tweet",
      post: { id: "1234567890123456789", author_id: "42", created_at: "2026-09-12T12:00:00Z", text: "A public claim", media: [] },
    },
    history: [{ role: "user", content: "PRIVATE_GROUP_MESSAGE" }],
    research: "PRIVATE_RESEARCH_DISCUSSION",
    approval: { sender: "PRIVATE_SENDER_UUID", timestamp: 2_000, version: draft.version,
      text: joinNoteWithSources(draft.text, draft.sources) },
  };
}

function loggerFixture() {
  const methods = {
    bulkInsertNewTweets: mock(async (_posts: unknown) => {}),
    createPipelineRun: mock(async (_data: unknown) => "pipeline-run-id"),
    completePipelineRun: mock(async (_id: string, _data: unknown) => {}),
    logNoteSubmission: mock(async (_note: unknown) => null),
    markCandidateSubmitted: mock(async (_runId: string, _noteId: string) => {}),
    markCandidateExpired: mock(async (_runId: string, _reason: string) => {}),
  };
  return { logger: methods as unknown as SupabaseLogger, ...methods };
}

function xRefusal(status: number, detail: string) {
  return Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { detail } } });
}

function quotaReturns(answer: typeof ROOMY_QUOTA) {
  return spyOn(quota, "fetchWritingQuota").mockResolvedValue(answer);
}

afterEach(() => mock.restore());

describe("approved Signal submission", () => {
  test("submits the exact approved text and source order once X's quota has room", async () => {
    quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote").mockResolvedValue({ data: { id: "note-id" } });
    const { logger, logNoteSubmission, markCandidateSubmitted } = loggerFixture();
    const fixture = conversationFixture();
    const before = JSON.stringify(fixture);
    expect(await createSignalSubmitter(logger)(fixture)).toEqual({ status: "submitted", noteId: "note-id" });
    const [tweetId, note] = post.mock.calls[0]!;
    expect(tweetId).toBe(fixture.tweetId);
    expect(note.text).toBe("This happened  in 2017. https://example.org/z-record https://example.org/a-record");
    expect(logNoteSubmission.mock.calls[0]![0]).toMatchObject({ note_id: "note-id", source_url: "https://example.org/z-record https://example.org/a-record" });
    expect(markCandidateSubmitted).toHaveBeenCalledWith("pipeline-run-id", "note-id");
    expect(JSON.stringify(fixture)).toBe(before);
  });

  test.each([
    ["no quota left", { ...ROOMY_QUOTA, remaining_quota: 0 }],
    ["an account X does not let write", { ...ROOMY_QUOTA, can_write_notes: false }],
  ])("%s keeps the note queued without preparing a run or calling X", async (_label, answer) => {
    quotaReturns(answer);
    const post = spyOn(api, "submitNote");
    const { logger, createPipelineRun } = loggerFixture();
    expect(await createSignalSubmitter(logger)(conversationFixture())).toEqual({ status: "quota_used_up" });
    expect(createPipelineRun).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  test("an unreadable quota defers without calling X", async () => {
    spyOn(quota, "fetchWritingQuota").mockRejectedValue(new Error("X unavailable"));
    const post = spyOn(api, "submitNote");
    const { logger } = loggerFixture();
    expect((await createSignalSubmitter(logger)(conversationFixture())).status).toBe("deferred");
    expect(post).not.toHaveBeenCalled();
  });

  test("a daily-limit refusal queues the note, and the retry reuses the prepared run and approved text", async () => {
    quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote")
      .mockRejectedValueOnce(xRefusal(403, "You have reached your daily limit"))
      .mockResolvedValueOnce({ data: { id: "note" } });
    const conversation = conversationFixture();
    const { logger, createPipelineRun } = loggerFixture();
    const callbacks = { onPrepared: (id: string) => { conversation.submissionRunId = id; }, onSubmitting: () => {} };
    const attempt = createSignalSubmitter(logger);
    expect(await attempt(conversation, callbacks)).toEqual({ status: "quota_used_up" });
    expect((await attempt(conversation, callbacks)).status).toBe("submitted");
    expect(createPipelineRun).toHaveBeenCalledTimes(1);
    expect(post.mock.calls.map(([, note]) => note.text)).toEqual([conversation.approval!.text, conversation.approval!.text]);
  });

  test("persists the prepared run and submitting state before the actual X call", async () => {
    const order: string[] = [];
    spyOn(quota, "fetchWritingQuota").mockImplementation(async () => { order.push("quota"); return ROOMY_QUOTA; });
    spyOn(api, "submitNote").mockImplementation(async () => { order.push("X"); return { data: { id: "note" } }; });
    const { logger } = loggerFixture();
    const callbacks = { onPrepared: () => { order.push("prepared"); }, onSubmitting: () => { order.push("submitting"); } };
    expect((await createSignalSubmitter(logger)(conversationFixture(), callbacks)).status).toBe("submitted");
    expect(order).toEqual(["quota", "prepared", "submitting", "X"]);
  });

  test("a message received before the X call defers the submission", async () => {
    quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote");
    const { logger } = loggerFixture();
    expect((await createSignalSubmitter(logger)(conversationFixture(), { onSubmitting: () => false })).status).toBe("deferred");
    expect(post).not.toHaveBeenCalled();
  });

  test.each(["missing", "version", "text"])("an approval with %s mismatch never reaches the database or API", async (kind) => {
    const fixture = conversationFixture();
    if (kind === "missing") fixture.approval = undefined;
    else if (kind === "version") fixture.approval!.version = 2;
    else fixture.approval!.text = "Unapproved replacement text";
    const readQuota = quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote");
    const { logger, bulkInsertNewTweets } = loggerFixture();
    expect((await createSignalSubmitter(logger)(fixture)).status).toBe("error");
    expect(readQuota).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(bulkInsertNewTweets).not.toHaveBeenCalled();
  });

  test.each(["post", "conversation"])("a mismatched %s tweet ID never reaches the database or API", async (field) => {
    const fixture = conversationFixture();
    if (field === "post") fixture.inspection!.post!.id = "9876543210987654321";
    else fixture.tweetId = "9876543210987654321";
    quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote");
    const { logger, bulkInsertNewTweets } = loggerFixture();
    expect((await createSignalSubmitter(logger)(fixture)).status).toBe("error");
    expect(post).not.toHaveBeenCalled();
    expect(bulkInsertNewTweets).not.toHaveBeenCalled();
  });

  test.each(["tweet", "run", "completion"])("a failure preparing the %s database row never calls X", async (stage) => {
    quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote");
    const { logger, bulkInsertNewTweets, createPipelineRun, completePipelineRun } = loggerFixture();
    if (stage === "tweet") bulkInsertNewTweets.mockRejectedValue(new Error("DB unavailable"));
    if (stage === "run") createPipelineRun.mockRejectedValue(new Error("DB unavailable"));
    if (stage === "completion") completePipelineRun.mockRejectedValue(new Error("DB unavailable"));
    expect((await createSignalSubmitter(logger)(conversationFixture())).status).toBe("deferred");
    expect(post).not.toHaveBeenCalled();
  });

  test("private group history, research and member identity never enter shared database writes", async () => {
    quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote").mockResolvedValue({ data: { id: "note-id" } });
    const { logger, bulkInsertNewTweets, createPipelineRun, completePipelineRun, logNoteSubmission } = loggerFixture();
    await createSignalSubmitter(logger)(conversationFixture());
    const written = JSON.stringify([
      bulkInsertNewTweets.mock.calls, createPipelineRun.mock.calls, completePipelineRun.mock.calls,
      logNoteSubmission.mock.calls, post.mock.calls,
    ]);
    expect(written).not.toContain("PRIVATE_GROUP_MESSAGE");
    expect(written).not.toContain("PRIVATE_RESEARCH_DISCUSSION");
    expect(written).not.toContain("PRIVATE_SENDER_UUID");
    expect(written).toContain("draft_version");
    expect(written).toContain("This happened  in 2017.");
  });

  test("an accepted X note remains submitted when subsequent logging fails", async () => {
    quotaReturns(ROOMY_QUOTA);
    const post = spyOn(api, "submitNote").mockResolvedValue({ data: { id: "accepted-note-id" } });
    const { logger, logNoteSubmission } = loggerFixture();
    logNoteSubmission.mockRejectedValue(new Error("Notes logging unavailable"));
    spyOn(console, "error").mockImplementation(() => {});
    expect(await createSignalSubmitter(logger)(conversationFixture())).toEqual({ status: "submitted", noteId: "accepted-note-id" });
    expect(post).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["a transport failure", new Error("socket hang up")],
    ["a server error", xRefusal(503, "Service unavailable")],
  ])("%s during the X call is uncertain, never a retry", async (_label, failure) => {
    quotaReturns(ROOMY_QUOTA);
    spyOn(api, "submitNote").mockRejectedValue(failure);
    const { logger } = loggerFixture();
    expect((await createSignalSubmitter(logger)(conversationFixture())).status).toBe("uncertain");
  });

  test("an X answer without a note ID is uncertain", async () => {
    quotaReturns(ROOMY_QUOTA);
    spyOn(api, "submitNote").mockResolvedValue({ data: {} });
    const { logger } = loggerFixture();
    expect((await createSignalSubmitter(logger)(conversationFixture())).status).toBe("uncertain");
  });

  test("a deleted tweet expires the run", async () => {
    quotaReturns(ROOMY_QUOTA);
    spyOn(api, "submitNote").mockRejectedValue(xRefusal(404, "Not found"));
    const { logger, markCandidateExpired } = loggerFixture();
    expect(await createSignalSubmitter(logger)(conversationFixture())).toEqual({ status: "expired", reason: "tweet_deleted" });
    expect(markCandidateExpired).toHaveBeenCalledWith("pipeline-run-id", "tweet_deleted");
  });
});
