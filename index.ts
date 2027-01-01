import { createToolHandler, defineInputSchema, defineOutputSchema, defineToolSet } from "@fastgpt-plugin/sdk-factory";
import z from "zod";
import { collect, readLink, search } from "./client";

const secretSchema = z.object({
  apiKey: z.string().meta({
    title: "LinkDigest API Key",
    description: "LinkDigest API 密钥",
    "x-i18n": {
      title: { en: "LinkDigest API key", "zh-CN": "LinkDigest API 密钥" },
      description: {
        en: "Starts with ld_live_. Create one at linkdigest.dev/app/keys.",
        "zh-CN": "以 ld_live_ 开头，在 linkdigest.dev/app/keys 创建。",
      },
    },
    isSecret: true,
  }),
});

const PLATFORMS = ["douyin", "xiaohongshu", "bilibili", "wechat", "kuaishou", "toutiao", "tiktok", "youtube", "x", "web"] as const;

const readOutput = defineOutputSchema({
  status: {
    type: z.enum(["done", "reading"]),
    title: { en: "Status", "zh-CN": "状态" },
    description: {
      en: "done, or reading when a long video needs more time: then call Get a result with jobId.",
      "zh-CN": "done 表示读完；reading 表示长视频还在读，请用 jobId 调用「取结果」。",
    },
  },
  jobId: {
    type: z.string(),
    title: { en: "Job ID", "zh-CN": "任务编号" },
    description: { en: "The number of this read.", "zh-CN": "这次读取的编号。" },
  },
  text: {
    type: z.string(),
    title: { en: "Whole result", "zh-CN": "完整结果" },
    description: { en: "Everything in one Markdown text, ready for a model.", "zh-CN": "全部内容，一份 Markdown，可直接交给模型。" },
  },
  title: { type: z.string(), title: { en: "Title", "zh-CN": "标题" }, description: { en: "Title of the post.", "zh-CN": "作品标题。" } },
  author: { type: z.string(), title: { en: "Author", "zh-CN": "作者" }, description: { en: "Author of the post.", "zh-CN": "作品作者。" } },
  platform: { type: z.string(), title: { en: "Platform", "zh-CN": "平台" }, description: { en: "Where the post stands.", "zh-CN": "作品所在平台。" } },
  transcript: {
    type: z.string(),
    title: { en: "Transcript", "zh-CN": "逐字稿" },
    description: { en: "What is said in the video, one sentence a line.", "zh-CN": "视频里说的话，一句一行。" },
  },
  textOnScreen: {
    type: z.string(),
    title: { en: "Text in the picture", "zh-CN": "画面文字" },
    description: { en: "Text on screen or in the pictures.", "zh-CN": "画面或图片里的文字。" },
  },
  keyPoints: {
    type: z.array(z.string()),
    title: { en: "Key points", "zh-CN": "要点" },
    description: { en: "The main points of the post.", "zh-CN": "作品的主要内容。" },
  },
  sourceUrl: { type: z.string(), title: { en: "Link", "zh-CN": "原链接" }, description: { en: "Link of the post.", "zh-CN": "作品链接。" } },
  partial: {
    type: z.boolean(),
    title: { en: "Only a part", "zh-CN": "只读了一部分" },
    description: { en: "True when the credits covered only the first part of a long video.", "zh-CN": "积分只够读长视频的前一部分时为 true。" },
  },
  credits: {
    type: z.number(),
    title: { en: "Credits used", "zh-CN": "用掉的积分" },
    description: { en: "Credits this call took.", "zh-CN": "这次调用用掉的积分。" },
  },
});

const readHandler = createToolHandler({
  inputSchema: defineInputSchema({
    link: {
      type: z.string().min(1).max(4000),
      title: { en: "Link", "zh-CN": "链接" },
      description: {
        en: "Link of a video, post or article, or the whole share text that holds it. Keep every parameter of the link.",
        "zh-CN": "视频、笔记或文章的链接，也可以是 App 里复制的整段分享文字。链接里的参数要保留。",
      },
      isToolParam: true,
    },
    depth: {
      type: z.enum(["full", "transcript", "script"]).optional(),
      title: { en: "How much to read", "zh-CN": "读多少" },
      description: {
        en: "full: speech and everything on screen. transcript: speech first, fewer pictures, for long videos. script: speech only. Empty: chosen by length.",
        "zh-CN": "full：口播加画面文字。transcript：逐字稿优先，适合长视频。script：只要口播。不填则按长度自动选择。",
      },
      isToolParam: true,
    },
    translateTo: {
      type: z.string().regex(/^([a-z]{2}(-[A-Z]{2})?)?$/).optional(),
      title: { en: "Translate to", "zh-CN": "翻译成" },
      description: { en: "Optional language code such as en or zh-CN, 1 credit more.", "zh-CN": "可选，语言代码，例如 en 或 zh-CN，多用 1 积分。" },
      isToolParam: true,
    },
  }),
  outputSchema: readOutput,
  secretSchema,
  handler: (input, ctx) => readLink(input, { apiKey: ctx.secrets?.apiKey, signal: ctx.signal }),
});

const resultHandler = createToolHandler({
  inputSchema: defineInputSchema({
    jobId: {
      type: z.string().min(6).max(80),
      title: { en: "Job ID", "zh-CN": "任务编号" },
      description: { en: "The jobId of a read that was still running.", "zh-CN": "还没读完的那次读取返回的 jobId。" },
      isToolParam: true,
    },
  }),
  outputSchema: readOutput,
  secretSchema,
  handler: (input, ctx) => collect(input.jobId, { apiKey: ctx.secrets?.apiKey, signal: ctx.signal }),
});

const searchHandler = createToolHandler({
  inputSchema: defineInputSchema({
    query: {
      type: z.string().min(1).max(200),
      title: { en: "Topic", "zh-CN": "主题" },
      description: { en: "What the posts should be about.", "zh-CN": "想找什么主题的作品。" },
      isToolParam: true,
    },
    platform: {
      type: z.enum(PLATFORMS),
      title: { en: "Platform", "zh-CN": "平台" },
      description: { en: "Where to look.", "zh-CN": "在哪个平台找。" },
      isToolParam: true,
    },
    limit: {
      type: z.number().int().min(1).max(10).optional(),
      title: { en: "How many", "zh-CN": "几条" },
      description: { en: "1 to 10 links, 5 when empty.", "zh-CN": "1 到 10 条，不填为 5 条。" },
      isToolParam: true,
    },
  }),
  outputSchema: defineOutputSchema({
    results: {
      type: z.array(z.object({ title: z.string(), url: z.string(), author: z.string(), postedAt: z.string() })),
      title: { en: "Posts", "zh-CN": "作品" },
      description: { en: "Links with title, author and date. Hand a link to Read a link.", "zh-CN": "链接、标题、作者和日期，可以把链接交给「读链接」。" },
    },
    credits: {
      type: z.number(),
      title: { en: "Credits used", "zh-CN": "用掉的积分" },
      description: { en: "0 when nothing was found.", "zh-CN": "没找到时为 0。" },
    },
    note: {
      type: z.string(),
      title: { en: "Note", "zh-CN": "说明" },
      description: { en: "Why nothing was found.", "zh-CN": "没找到的原因。" },
    },
  }),
  secretSchema,
  handler: (input, ctx) => search(input, { apiKey: ctx.secrets?.apiKey, signal: ctx.signal }),
});

export default defineToolSet({
  manifest: {
    pluginId: "linkdigest",
    name: { en: "LinkDigest video to text", "zh-CN": "LinkDigest 视频转文字" },
    description: {
      en: "AI cannot watch a video from its link. This reads it: transcript, text on screen and key points from Douyin, Xiaohongshu, Bilibili, WeChat articles, Kuaishou, Weibo, TikTok, YouTube, X and Instagram.",
      "zh-CN": "AI 看不懂视频链接，LinkDigest 帮它读：抖音、小红书、B站、公众号、快手、微博、TikTok、YouTube、X 和 Instagram 的逐字稿、画面文字和要点。",
    },
    version: "0.1.0",
    versionDescription: { en: "Read a link, get a result, find posts", "zh-CN": "读链接、取结果、按主题找作品" },
    tags: ["tools"],
    author: "LinkDigest",
  },
  secretSchema,
  children: [
    {
      id: "read",
      name: { en: "Read a link", "zh-CN": "读链接" },
      description: {
        en: "Turn the link of a video, post or article into text.",
        "zh-CN": "把视频、笔记或文章的链接变成文字。",
      },
      handler: readHandler,
    },
    {
      id: "result",
      name: { en: "Get a result", "zh-CN": "取结果" },
      description: { en: "Get a long video that was still being read.", "zh-CN": "取回还没读完的长视频。" },
      handler: resultHandler,
    },
    {
      id: "search",
      name: { en: "Find posts", "zh-CN": "按主题找作品" },
      description: { en: "Find public posts on a topic on one platform.", "zh-CN": "在一个平台上按主题找公开作品。" },
      handler: searchHandler,
    },
  ],
});
