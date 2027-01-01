/** The only address this plugin talks to. */
const HOST = "linkdigest.dev";
const API = `https://${HOST}/api/v1`;

/** FastGPT ends a long call, so a read that takes longer is handed back with its number (`jobId`) for the second tool. */
export const PATIENCE_MS = 90_000;

export type Read = {
  status: "done" | "reading";
  jobId: string;
  text: string;
  title: string;
  author: string;
  platform: string;
  transcript: string;
  textOnScreen: string;
  keyPoints: string[];
  sourceUrl: string;
  partial: boolean;
  credits: number;
};

export type Found = { title: string; url: string; author: string; postedAt: string };

type Answer = { status: number; body: Record<string, unknown> };
type Ask = { apiKey: unknown; signal?: AbortSignal | undefined };

const text = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** An error of fetch quotes a header it cannot send, so a key with such characters never reaches it. */
export function checkKey(apiKey: unknown): string {
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!/^ld_live_[\x21-\x7e]+$/.test(key)) {
    throw new Error(`The LinkDigest API key is missing or not complete. It starts with ld_live_. Create one at ${HOST}/app/keys。请填写完整的 LinkDigest API 密钥。`);
  }
  return key;
}

async function call(method: "GET" | "POST", url: string, { apiKey, signal }: Ask, body?: unknown): Promise<Answer> {
  const key = checkKey(apiKey);
  const limit = AbortSignal.timeout(40_000);
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        "User-Agent": "linkdigest-fastgpt/0.1.0",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // A redirect would carry the key to another address.
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
  } catch (error) {
    if (signal?.aborted) throw new Error("The call was cancelled. 已取消。");
    throw new Error(`LinkDigest did not answer (${(error as Error)?.name || "network error"}). Try again in a moment. 请稍后再试。`);
  }
  return { status: response.status, body: record(await response.json().catch(() => null)) };
}

/** What a refusal says to the person who runs the workflow. Nothing that was refused is charged. */
function refusal({ status, body }: Answer): Error {
  const code = text(body.error_code);
  if (status === 401) return new Error(`LinkDigest does not know this API key. Check it at ${HOST}/app/keys。API 密钥无效，请检查。`);
  if (code === "quota_exceeded") return new Error(`The limit set on this API key is reached. Change it at ${HOST}/app/keys。这把密钥的上限已用完。`);
  if (status === 402) return new Error(`Not enough credits for this. Nothing was charged. ${HOST}/app/billing。积分不够，没有扣费。`);
  if (status === 429) return new Error("Too many calls at once. Try again in a minute. 请求太快，请一分钟后再试。");
  const said = text(body.error) || text(body.message);
  return new Error((said || `LinkDigest answered with status ${status}.`).slice(0, 400));
}

const lines = (v: unknown): string =>
  list(v)
    .map((x) => (typeof x === "string" ? x : text(record(x).text)))
    .filter(Boolean)
    .join("\n");

export function toRead(body: Record<string, unknown>, jobId = ""): Read {
  return {
    status: "done",
    jobId,
    text: text(body.raw_markdown),
    title: text(body.title),
    author: text(body.author),
    platform: text(body.platform),
    transcript: lines(body.transcript),
    textOnScreen: lines(body.ocr_text),
    keyPoints: list(body.key_points).map(text).filter(Boolean),
    sourceUrl: text(body.source_url),
    partial: Object.keys(record(body.partial)).length > 0,
    credits: typeof body.credits === "number" ? body.credits : 0,
  };
}

const reading = (jobId: string): Read => ({
  status: "reading", jobId, text: "", title: "", author: "", platform: "", transcript: "", textOnScreen: "", keyPoints: [], sourceUrl: "", partial: false, credits: 0,
});

/** The number of a running read. Only the plain number is put into an address. */
function jobOf(v: unknown): string {
  const id = text(v).trim();
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) throw new Error("jobId is not the number of a LinkDigest read. jobId 不正确。");
  return id;
}

async function follow(jobId: string, ask: Ask, until: number): Promise<Read> {
  while (true) {
    const answer = await call("GET", `${API}/digest/${jobOf(jobId)}?wait=20`, ask);
    if (answer.status === 200) return toRead(answer.body, jobId);
    if (answer.status !== 202) throw refusal(answer);
    if (Date.now() >= until) return reading(jobId);
    await new Promise((done) => setTimeout(done, 1_000));
  }
}

export async function readLink(
  input: { link: string; depth?: string | undefined; translateTo?: string | undefined },
  ask: Ask,
  patience = PATIENCE_MS
): Promise<Read> {
  const until = Date.now() + patience;
  const answer = await call("POST", `${API}/digest`, ask, {
    url: input.link,
    ...(input.depth ? { depth: input.depth } : {}),
    ...(input.translateTo ? { translate_to: input.translateTo } : {}),
  });
  if (answer.status === 200) return toRead(answer.body);
  const id = text(answer.body.jobId);
  if (answer.status === 202 && id) return follow(id, ask, until);
  throw refusal(answer);
}

export const collect = (jobId: string, ask: Ask, patience = PATIENCE_MS): Promise<Read> => follow(jobId, ask, Date.now() + patience);

export async function search(
  input: { query: string; platform: string; limit?: number | undefined },
  ask: Ask
): Promise<{ results: Found[]; credits: number; note: string }> {
  const answer = await call("POST", `${API}/search`, ask, { query: input.query, platform: input.platform, limit: input.limit ?? 5 });
  if (answer.status !== 200) throw refusal(answer);
  const why = record(answer.body.empty_reason);
  return {
    results: list(answer.body.results)
      .map(record)
      .map((r) => ({ title: text(r.title), url: text(r.url), author: text(r.author), postedAt: text(r.posted_at) }))
      .filter((r) => r.url),
    credits: typeof answer.body.credits === "number" ? answer.body.credits : 0,
    note: text(why.message),
  };
}
