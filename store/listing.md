Name: Better Next for YouTube
Summary (≤132): Picks a next video that is actually related to the one you are watching.
Category: Entertainment
Language: English

Description:
YouTube's autoplay often jumps to something that has nothing to do with what you were watching. Better Next picks a related video instead.

Beside each video you see its pick, the reason for it and a few alternatives. When the video ends, a short countdown plays the pick. You can cancel it, play it right away, or press "Not this one" to never see that video suggested again.

It knows a series, so chapter 2 follows chapter 1. It avoids repeats and videos you have already watched. Playlists and live streams are left alone, and if nothing related is found, YouTube's own autoplay carries on.

Optional: Chrome's built-in AI can make the final choice from the shortlist, on your own computer.

No account, no server, no analytics. Not affiliated with YouTube or Google.

Privacy policy: https://github.com/M0xoo/better-next/blob/main/PRIVACY.md
Homepage: https://github.com/M0xoo/better-next
Support: https://github.com/M0xoo/better-next/issues

Single purpose: Choose and play a related next video on YouTube.

Permission justifications:
- storage: keep the user's two settings, and the lists of watched and rejected videos so they are not suggested again. Stored only in the browser.
- Host access (www.youtube.com content scripts): read the current video's title, tags, description and sidebar, search YouTube for related videos, and show the pick beside the player.
- Remote code: No. All code ships in the package.

Data usage: web history (YouTube videos opened) and website content (the current video's details) are used only in the user's browser to choose the next video. Words from the video's details are sent to YouTube as searches. Nothing is sent to the developer, sold, or used for anything else.
