# Chrome Web Store submission

All files are in this folder. Dashboard: https://chrome.google.com/webstore/devconsole

## 1. New item
Upload `better-next-0.1.0.zip`. Name and summary are filled in from it.

## 2. Store listing
**Description**
```
YouTube's autoplay often jumps to something that has nothing to do with what you were watching. Better Next picks a related video instead.

Beside each video you see its pick, the reason for it and a few alternatives. When the video ends, a short countdown plays the pick. You can cancel it, play it right away, or press "Not this one" to never see that video suggested again.

It knows a series, so chapter 2 follows chapter 1. It avoids repeats and videos you have already watched. Playlists and live streams are left alone, and if nothing related is found, YouTube's own autoplay carries on.

Optional: Chrome's built-in AI can make the final choice from the shortlist, on your own computer.

No account, no server, no analytics. Not affiliated with YouTube or Google.
```
**Category:** Entertainment. **Language:** English.

**Store icon:** `store-icon-128.png`
**Screenshots:** `screenshot-1-before-after.png`, `screenshot-2-panel.png`, `screenshot-3-countdown.png`
**Small promo tile:** `promo-440x280.png`

**Homepage URL**
```
https://github.com/M0xoo/better-next
```
**Support URL**
```
https://github.com/M0xoo/better-next/issues
```

## 3. Privacy
**Single purpose**
```
Choose and play a related next video on YouTube.
```
**storage justification**
```
Keeps the user's two settings, and the lists of watched and rejected videos so they are not suggested again. Stored only in the browser.
```
**Host permission justification**
```
The content scripts run only on www.youtube.com. They read the current video's title, tags, description and sidebar, search YouTube for related videos, and show the pick beside the player.
```
**Remote code:** No, I am not using remote code.

**Data usage:** tick **Web history** and **Website content**.
Watched YouTube videos are remembered in the browser, and words from the current video's details are sent to YouTube as searches. Nothing goes to the developer.
Then read the three certifications below it and tick them if you agree.

**Privacy policy URL**
```
https://github.com/M0xoo/better-next/blob/main/PRIVACY.md
```

## 4. Distribution
Free, Public, all regions. Then **Submit for review**.
