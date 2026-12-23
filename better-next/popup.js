const $ = (id) => document.getElementById(id);
const OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

chrome.storage.local.get({ autoplay: true, ai: true }).then((s) => {
  for (const k in s) {
    $(k).checked = s[k];
    $(k).onchange = () => chrome.storage.local.set({ [k]: $(k).checked });
  }
});

$('reset').onclick = async () => {
  await chrome.storage.local.remove(['history', 'rejected']);
  $('reset').textContent = 'Done';
};

async function refresh() {
  let state = 'unavailable';
  try { state = await LanguageModel.availability(OPTIONS); } catch {}
  $('download').hidden = state !== 'downloadable';
  $('status').textContent = {
    available: 'On-device AI is ready. Nothing you watch is sent to an AI service.',
    downloadable: 'Optional: a one-time download of several GB from Google. Until then the built-in ranking picks.',
    downloading: 'Chrome is downloading the model. The built-in ranking picks until it is ready.',
    unavailable: 'On-device AI is not available in this Chrome. The built-in ranking picks instead.',
  }[state];
}

$('download').onclick = async () => {
  $('download').hidden = true;
  $('status').textContent = 'Starting the download…';
  try {
    const session = await LanguageModel.create({
      ...OPTIONS,
      monitor: (m) => m.addEventListener('downloadprogress', (e) => {
        $('status').textContent = `Downloading: ${Math.round(e.loaded * 100)}%. You can close this window.`;
      }),
    });
    session.destroy();
    refresh();
  } catch (e) {
    $('status').textContent = `The download did not start: ${e.message}`;
    $('download').hidden = false;
  }
};

refresh();
