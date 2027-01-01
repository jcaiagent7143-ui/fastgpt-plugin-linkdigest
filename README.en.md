# LinkDigest video to text

Gives a FastGPT app the words of a video, a post or an article from its link. Works with Douyin, Xiaohongshu (RedNote), Bilibili, WeChat articles, Kuaishou, Weibo, Toutiao, TikTok, YouTube, X and Instagram.

## API key

1. Sign in at [linkdigest.dev](https://linkdigest.dev/signin?ref=fastgpt&next=/app/keys) and create a key. It starts with `ld_live_`.
2. Paste it into the plugin's settings in FastGPT.

A new account has 5 credits. Then 250 credits are $5 ([prices](https://linkdigest.dev/pricing?ref=fastgpt)). You can give a key its own limit, so that a public app never spends more than you allow.

## Tools

**Read a link**

| Input | |
| --- | --- |
| Link | The link, or the whole share text copied from an app. Keep the link's parameters. |
| How much to read | `full`: speech and everything on screen. `transcript`: speech first, for long videos. `script`: speech only. Empty: chosen by length. |
| Translate to | Optional, for example `en` or `zh-CN`. |

It gives the whole result as Markdown (`text`) and also the title, author, transcript, text in the picture, key points, whether only a part was read, and the credits used.

A call waits up to 90 seconds. If a long video needs more, `status` is `reading`: pass `jobId` to **Get a result** a little later. The video is not charged twice.

**Get a result** takes the `jobId`.

**Find posts** takes a topic, a platform and how many links you want. Hand a link to **Read a link**.

## Credits

A post with up to 6 pictures takes 1 credit. A video takes 1 plus 1 for each started minute, or with `script` 1 for each started 2 minutes. A search takes 1, on Douyin and Xiaohongshu 4. A link that cannot be read and a search that finds nothing take none.

## What is sent

Only the link or the topic of the call, its options and your key, and only to linkdigest.dev. The plugin reads public posts. It does not sign in to any platform and stores nothing.
