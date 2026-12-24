<p align="center"><img src="better-next/icons/128.png" width="80" alt=""></p>
<h1 align="center">Better Next for YouTube</h1>
<p align="center">A Chrome extension that plays a next video that has something to do with the one you just watched.</p>
<p align="center"><a href="https://chromewebstore.google.com/detail/better-next-for-youtube/innodaliiceabiddgcbngjadfdbaconn"><b>Add to Chrome</b></a></p>

![Better Next beside a video, offering the next chapter of the series](docs/panel.png)

I had a very bad experience with autoplay on YouTube: the next video was never related to the one I was watching. So I made this.

![Before: YouTube autoplay queues an unrelated food video. After: Better Next queues a related one.](docs/before-after.png)

| You are watching | YouTube's first suggestion | Better Next |
|---|---|---|
| Never Gonna Give You Up | A Christmas songs playlist | Another Rick Astley song |
| Piano Ghibli Collection 1 | Rainy café ambience | Piano Ghibli Collection 2 |

<sub>Real results from signed-out test runs in December 2026. YouTube's suggestions change on every visit.</sub>

## What it does

- **Shows its pick beside the video**, with the reason it was chosen and four alternatives.
- **Plays it when the video ends**, after an 8-second countdown you can cancel.
- **Learns what to skip.** "Not this one" removes a video for good, and videos you have watched do not come back.
- **Knows a series.** After chapter 1 comes chapter 2.
- **Stays out of the way.** Playlists and live streams are left alone, and if nothing related turns up, YouTube's autoplay carries on as usual.

![The countdown at the end of a video](docs/countdown.png)

## Install

**[Install Better Next from the Chrome Web Store](https://chromewebstore.google.com/detail/better-next-for-youtube/innodaliiceabiddgcbngjadfdbaconn)**, then refresh any open YouTube tabs.

### From source

1. [Download this repository](https://github.com/M0xoo/better-next/archive/refs/heads/main.zip) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `better-next` folder inside it.
4. Refresh any open YouTube tabs.

Keep the folder where it is: Chrome loads the extension from there.

## How it chooses

1. It reads the current video's title, tags, description and channel.
2. It collects candidates from YouTube's sidebar and from up to four topic searches.
3. It ranks them. The next episode wins, then videos on the same topic. Repeats of the same video or song are pushed down, and unrelated videos are dropped.
4. Optionally, Chrome's built-in AI (Gemini Nano) makes the final choice from the top eight. It runs on your computer. Click the extension's icon to download it, a one-time download of a few GB. This step is experimental.

The ranking is plain JavaScript in [`core.js`](better-next/core.js), with no dependencies and no build step.

## Privacy

No account, no server, no analytics. Topic searches go to YouTube without your login, so they do not enter your YouTube search history. What you watched and rejected is stored only in your browser, and one click in the popup clears it. See the [privacy policy](PRIVACY.md).

## Known limits

- YouTube may temporarily refuse searches after a lot of them in a short time. Until it recovers, Better Next can only choose from the sidebar.
- It reads YouTube's page data, so a YouTube redesign can break it. Please [open an issue](https://github.com/M0xoo/better-next/issues) if it does.

## Development

The tests need Node and Google Chrome on macOS. Each scenario starts Chrome with a throwaway profile.

```sh
node test/e2e.mjs /tmp panel     # also: cancel, advance, refused, ai, popup
node test/live.mjs aircAruvnKk   # ranking on live data; use sparingly
```

## License

[MIT](LICENSE). Not affiliated with YouTube or Google.
