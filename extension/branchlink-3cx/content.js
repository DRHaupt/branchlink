// Isolated content script in the 3CX web client. Picks out an external caller's
// number from notifications (via hook.js) or from incoming-call text on the page.

const PHONE = /(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}/;
const INCOMING = /\bincoming\b|\bis calling\b|\bcalling you\b|\binbound\b/i;

/** First phone number with at least 10 digits; internal extensions (3–4 digits) are ignored. */
function extract(text) {
  const m = String(text || '').match(PHONE);
  if (!m) return null;
  return m[0].replace(/\D/g, '').length >= 10 ? m[0].trim() : null;
}

let last = { number: '', at: 0 };
function report(number, source) {
  const now = Date.now();
  if (number === last.number && now - last.at < 30_000) return;
  last = { number, at: now };
  try {
    chrome.runtime.sendMessage({ type: 'incoming', number, source });
  } catch {
    /* extension was reloaded; the page will pick up the new one on refresh */
  }
}

// 1. Desktop notifications 3CX creates (most reliable: doesn't depend on page layout).
window.addEventListener('message', (e) => {
  if (e.source !== window || !e.data || e.data.__branchlink3cx !== true) return;
  const n = extract(e.data.text);
  if (n) report(n, 'notification');
});

// 2. Fallback: an incoming-call panel appearing on the page.
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'svg']);
function scan(node) {
  if (!node || node.nodeType !== 1 || SKIP.has(node.nodeName)) return;
  // Visible text only: never code or styles that happen to contain digits.
  const text = typeof node.innerText === 'string' ? node.innerText : '';
  if (text.length > 500 || !INCOMING.test(text)) return;
  const n = extract(text);
  if (n) report(n, 'page');
}
const observer = new MutationObserver((mutations) => {
  for (const m of mutations) {
    for (const node of m.addedNodes) scan(node);
    if (m.type === 'characterData' && m.target.parentElement) scan(m.target.parentElement);
  }
});
function start() {
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}
if (document.documentElement) start();
else document.addEventListener('readystatechange', start, { once: true });

// 3. Fallback: some web clients flash the tab title during a call.
let lastTitle = '';
setInterval(() => {
  if (document.title === lastTitle) return;
  lastTitle = document.title;
  if (INCOMING.test(lastTitle)) {
    const n = extract(lastTitle);
    if (n) report(n, 'title');
  }
}, 1000);
