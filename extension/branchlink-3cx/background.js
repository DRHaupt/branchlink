// Receives incoming-call numbers from the 3CX web client tab and shows the caller in BranchLink.

const DEFAULTS = { pbxOrigin: '', branchlinkUrl: '', reuseTab: true, log: [], debug: false, debugLog: [], connected: null };

async function settings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
}

/** Inject the watchers into the 3CX web client only (the origin the person chose and granted). */
async function register(pbxOrigin) {
  const existing = await chrome.scripting.getRegisteredContentScripts();
  if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: existing.map((s) => s.id) });
  if (!pbxOrigin) return;
  const matches = [`${pbxOrigin}/*`];
  await chrome.scripting.registerContentScripts([
    // Runs in the page itself so it can see the notifications 3CX creates.
    { id: 'bl-hook', matches, js: ['hook.js'], world: 'MAIN', runAt: 'document_start', allFrames: true, persistAcrossSessions: true },
    // Runs isolated: filters, de-duplicates and forwards numbers to this service worker.
    { id: 'bl-content', matches, js: ['content.js'], runAt: 'document_start', allFrames: true, persistAcrossSessions: true },
  ]);
}

const lastSeen = new Map(); // number -> time, so one call doesn't open several tabs

async function showCaller(number, source, { force = false } = {}) {
  const s = await settings();
  if (!s.branchlinkUrl) return { ok: false, error: 'Set the BranchLink address in the extension settings.' };
  const now = Date.now();
  if (!force && (lastSeen.get(number) ?? 0) > now - 30_000) return { ok: true, skipped: true };
  lastSeen.set(number, now);

  const base = s.branchlinkUrl.replace(/\/+$/, '');
  const url = `${base}/call?number=${encodeURIComponent(number)}`;
  const log = [{ at: new Date().toISOString(), number, source }, ...s.log].slice(0, 20);
  await chrome.storage.local.set({ log });

  if (s.reuseTab) {
    const tabs = await chrome.tabs.query({});
    const existing = tabs.find((t) => t.url && t.url.startsWith(`${base}/call`));
    if (existing?.id !== undefined) {
      await chrome.tabs.update(existing.id, { url, active: true });
      if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true });
      return { ok: true, reused: true };
    }
  }
  await chrome.tabs.create({ url, active: true });
  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'incoming' && typeof msg.number === 'string') {
    showCaller(msg.number, msg.source ?? 'unknown', { force: !!msg.test }).then(sendResponse);
    return true;
  }
  if (msg?.type === 'hello') {
    chrome.storage.local.set({ connected: { at: new Date().toISOString(), url: msg.url, frame: msg.frame } });
    return false;
  }
  if (msg?.type === 'debug') {
    settings().then((s) => {
      if (!s.debug) return;
      const debugLog = [{ at: new Date().toISOString(), source: msg.source, text: msg.text, verdict: msg.verdict }, ...s.debugLog].slice(0, 50);
      chrome.storage.local.set({ debugLog });
    });
    return false;
  }
  if (msg?.type === 'configure') {
    register(msg.pbxOrigin)
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
    return true;
  }
  return false;
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
