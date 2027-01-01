import { afterEach, describe, expect, it, vi } from "vitest";
import { checkKey, collect, readLink, search } from "./client";

const ask = { apiKey: `ld_live_${"x".repeat(20)}` };
const done = {
  raw_markdown: "# Title", title: "Title", author: "A", platform: "douyin", transcript: [{ t: 0, text: "one" }, { t: 2, text: "two" }],
  ocr_text: ["on screen"], key_points: ["point"], source_url: "https://example.com/1", credits: 3, partial: null,
};

function play(...answers: [number, unknown][]) {
  const sent: { method: string; url: string; body: unknown; redirect: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ method: String(init.method), url, body: init.body ? JSON.parse(String(init.body)) : undefined, redirect: String(init.redirect) });
    const [status, body] = answers.shift() ?? [500, {}];
    return new Response(JSON.stringify(body), { status });
  });
  return sent;
}

afterEach(() => vi.unstubAllGlobals());

describe("reading a link", () => {
  it("gives the text and sends only what was filled in", async () => {
    const sent = play([200, done]);
    const read = await readLink({ link: "https://example.com/1" }, ask);
    expect(read).toMatchObject({ status: "done", text: "# Title", transcript: "one\ntwo", textOnScreen: "on screen", keyPoints: ["point"], partial: false, credits: 3 });
    expect(sent).toEqual([{ method: "POST", url: "https://linkdigest.dev/api/v1/digest", body: { url: "https://example.com/1" }, redirect: "error" }]);
  });

  it("waits for a running read and asks for the same job", async () => {
    const sent = play([202, { jobId: "abcdef12" }], [200, done]);
    expect((await readLink({ link: "L", depth: "script" }, ask)).jobId).toBe("abcdef12");
    expect(sent[1]).toMatchObject({ method: "GET", url: "https://linkdigest.dev/api/v1/digest/abcdef12?wait=20" });
  });

  it("hands back the number when the time is over, and the second tool takes it", async () => {
    play([202, { jobId: "abcdef12" }], [202, {}], [200, done]);
    expect(await readLink({ link: "L" }, ask, 0)).toMatchObject({ status: "reading", jobId: "abcdef12", text: "" });
    expect((await collect("abcdef12", ask)).status).toBe("done");
  });

  it("puts nothing but a plain number into an address", async () => {
    const sent = play();
    await expect(collect("../usage", ask)).rejects.toThrow("jobId");
    expect(sent).toEqual([]);
  });
});

describe("refusals", () => {
  it.each([
    [401, {}, "does not know this API key"],
    [402, { error_code: "insufficient_credits", buy_url: "https://linkdigest.dev/pay?signed=1" }, "Not enough credits"],
    [402, { error_code: "quota_exceeded" }, "limit set on this API key"],
    [429, {}, "Try again in a minute"],
    [422, { error: "This post was deleted." }, "This post was deleted."],
  ])("%i says what to do and never shows a payment link", async (status, body, words) => {
    play([status as number, body]);
    const error = await readLink({ link: "L" }, ask).catch((e: Error) => e);
    expect((error as Error).message).toContain(words);
    expect((error as Error).message).not.toContain("signed=");
  });

  it("stops a key that cannot be one before it is sent, without repeating it", () => {
    expect(() => checkKey("sk-something")).toThrow(/ld_live_/);
    expect(() => checkKey("sk-something")).not.toThrow(/sk-something/);
    expect(() => checkKey("")).toThrow();
  });
});

it("finds posts and leaves out a row without a link", async () => {
  play([200, { results: [{ title: "t", url: "https://example.com/2", author: "A", posted_at: "2026-12-30" }, { title: "none" }], credits: 1 }]);
  expect(await search({ query: "q", platform: "x" }, ask)).toEqual({ results: [{ title: "t", url: "https://example.com/2", author: "A", postedAt: "2026-12-30" }], credits: 1, note: "" });
});
