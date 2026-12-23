// Runs in the page itself: asks YouTube's own router to open a video, which keeps
// fullscreen and avoids a full reload. content.js falls back to a normal load if this fails.
document.addEventListener('better-next:go', (e) => {
  const videoId = String(e.detail || '');
  if (!/^[\w-]{11}$/.test(videoId)) return;
  document.querySelector('ytd-app')?.dispatchEvent(new CustomEvent('yt-navigate', {
    bubbles: true,
    composed: true,
    detail: {
      endpoint: {
        watchEndpoint: { videoId },
        commandMetadata: { webCommandMetadata: { url: `/watch?v=${videoId}`, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } },
      },
    },
  }));
});
