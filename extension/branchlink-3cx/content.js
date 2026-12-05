// Isolated content script in the 3CX web client. Decides when something it sees
// is an incoming external call and forwards the number to the extension.

const PHONE = /(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}/;
// Must say the call is incoming; "Call ended", "Missed call" and history rows don't count.
const INCOMING = /\bincoming\b|\bis calling\b|\bcalling you\b|\bringing\b/i;
const NOT_INCOMING = /\bcall ended\b|\bmissed\b|\bended\b/i;
const STARTED = Date.now();
const GRACE_MS = 4000; // ignore what's already on screen when the page loads (call history)

/** First phone number with at least 10 digits; internal extensions (3–5 digits) are ignored. */
function extract(text) {
  const m = String(text || '').match(PHONE);
  if (!m) return null;
  return m[0].replace(/\D/g, '').length >= 10 ? m[0].trim() : null;
}

let debug = false;
chrome.storage.local.get('debug').then((s) => (debug = !!s.debug)).catch(() => {});
chrome.storage.onChanged.addListener((c) => {
  if (c.debug) debug = !!c.debug.newValue;
});

function send(msg) {
  try {
    chrome.runtime.sendMessage(msg);
  } catch {
    /* extension was reloaded; refresh the 3CX tab to reconnect */
  }
}

function note(source, text, verdict) {
  if (debug) send({ type: 'debug', source, text: String(text).replace(/\s+/g, ' ').trim().slice(0, 160), verdict });
}

let last = { number: '', at: 0 };
function consider(source, text) {
  // Only log non-incoming text that carries a phone number, to keep diagnostics readable.
  if (!INCOMING.test(text)) return extract(text) ? note(source, text, 'not an incoming call') : undefined;
  if (NOT_INCOMING.test(text)) return note(source, text, 'call ended or missed');
  const n = extract(text);
  if (!n) return note(source, text, 'no external number (internal extension?)');
  const now = Date.now();
  if (n === last.number && now - last.at < 30_000) return note(source, text, 'same call, already shown');
  last = { number: n, at: now };
  note(source, text, `opened BranchLink for ${n}`);
  send({ type: 'incoming', number: n, source });
}

// Tell the extension this tab is connected (shown on the settings page).
send({ type: 'hello', url: location.origin + location.pathname, frame: window === window.top ? 'main page' : 'frame' });

// 1. Notifications and service-worker messages (from hook.js).
window.addEventListener('message', (e) => {
  if (e.source !== window || !e.data || e.data.__branchlink3cx !== true) return;
  consider(e.data.kind, e.data.text);
});

// 2. The incoming-call popup on the page. Looks for visible "Incoming" text that
//    appears or becomes visible, then reads the number from its surrounding box.
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'svg']);
function visible(el) {
  return !!(el && el.getClientRects && el.getClientRects().length);
}
function scanRoot(root) {
  if (!root || root.nodeType !== 1 || SKIP.has(root.nodeName) || !visible(root)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (t) => (INCOMING.test(t.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
  });
  let t;
  let checked = 0;
  while ((t = walker.nextNode()) && checked++ < 20) {
    // Climb from the "Incoming" label to the smallest box that also holds a phone number.
    let el = t.parentElement;
    for (let i = 0; el && i < 6; i++, el = el.parentElement) {
      if (SKIP.has(el.nodeName) || !visible(el)) break;
      const text = el.innerText || '';
      if (text.length > 400) break;
      if (extract(text)) {
        consider('page', text);
        break;
      }
    }
  }
}

const pending = new Set();
let timer = 0;
function queue(node) {
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  if (!el) return;
  pending.add(el);
  if (!timer) {
    timer = setTimeout(() => {
      timer = 0;
      if (Date.now() - STARTED < GRACE_MS) return pending.clear();
      const roots = [...pending];
      pending.clear();
      for (const r of roots) scanRoot(r);
    }, 250);
  }
}
const observer = new MutationObserver((mutations) => {
  for (const m of mutations) {
    if (m.type === 'childList') m.addedNodes.forEach(queue);
    else queue(m.target);
  }
});
function start() {
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'open'],
  });
}
if (document.documentElement) start();
else document.addEventListener('readystatechange', start, { once: true });

// 3. The tab title, which some web clients change while a call rings.
let lastTitle = document.title;
setInterval(() => {
  if (document.title === lastTitle) return;
  lastTitle = document.title;
  consider('title', lastTitle);
}, 1000);
