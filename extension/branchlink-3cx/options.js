const $ = (id) => document.getElementById(id);

function origin(value) {
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
}

function setStatus(text, ok = true) {
  $('status').textContent = text;
  $('status').className = ok ? 'ok' : 'err';
}

async function renderLog() {
  const { log = [] } = await chrome.storage.local.get('log');
  $('log').innerHTML = '';
  for (const row of log) {
    const tr = document.createElement('tr');
    for (const v of [new Date(row.at).toLocaleString(), row.number, row.source]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.appendChild(td);
    }
    $('log').appendChild(tr);
  }
  $('empty').hidden = log.length > 0;
}

function cell(tr, v) {
  const td = document.createElement('td');
  td.textContent = v;
  tr.appendChild(td);
}

async function renderConnection() {
  const { connected, pbxOrigin } = await chrome.storage.local.get(['connected', 'pbxOrigin']);
  const el = $('conn');
  if (!pbxOrigin) {
    el.textContent = 'Not set up yet. Enter your 3CX web client address above and save.';
    el.className = 'muted';
  } else if (!connected || !connected.url.startsWith(pbxOrigin)) {
    el.textContent = `No 3CX tab has connected yet. Open ${pbxOrigin} in this browser and reload the tab. If it still says this, check the address matches your browser bar exactly.`;
    el.className = 'err';
  } else {
    el.textContent = `Connected to the 3CX web client (${connected.frame}), last loaded ${new Date(connected.at).toLocaleString()}.`;
    el.className = 'ok';
  }
}

async function renderDebug() {
  const { debugLog = [], debug = false } = await chrome.storage.local.get(['debugLog', 'debug']);
  $('debug').checked = debug;
  $('dlog').innerHTML = '';
  for (const r of debugLog) {
    const tr = document.createElement('tr');
    cell(tr, new Date(r.at).toLocaleTimeString());
    cell(tr, r.source);
    cell(tr, r.text);
    cell(tr, r.verdict);
    $('dlog').appendChild(tr);
  }
  $('dempty').hidden = debugLog.length > 0;
}

$('debug').addEventListener('change', async () => {
  await chrome.storage.local.set({ debug: $('debug').checked });
  $('dstatus').textContent = $('debug').checked ? 'Recording. Reload the 3CX tab, then take a test call.' : 'Stopped.';
});
$('clear').addEventListener('click', async () => {
  await chrome.storage.local.set({ debugLog: [] });
  renderDebug();
});
$('copy').addEventListener('click', async () => {
  const s = await chrome.storage.local.get(['debugLog', 'connected', 'pbxOrigin']);
  const text = [
    `3CX address: ${s.pbxOrigin ?? 'not set'}`,
    `Connected: ${s.connected ? `${s.connected.frame} at ${s.connected.at}` : 'never'}`,
    `Browser: ${navigator.userAgent}`,
    '',
    ...(s.debugLog ?? []).map((r) => `${r.at} | ${r.source} | ${r.text} | ${r.verdict}`),
  ].join('\n');
  await navigator.clipboard.writeText(text);
  $('dstatus').textContent = 'Copied.';
});

async function load() {
  renderConnection();
  renderDebug();
  const s = await chrome.storage.local.get(['pbxOrigin', 'branchlinkUrl', 'reuseTab']);
  $('pbx').value = s.pbxOrigin ?? '';
  $('bl').value = s.branchlinkUrl ?? '';
  $('reuse').checked = s.reuseTab ?? true;
  renderLog();
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pbxOrigin = origin($('pbx').value);
  const bl = origin($('bl').value);
  if (!pbxOrigin) return setStatus('Enter the 3CX web client address, starting with https://', false);
  if (!bl) return setStatus('Enter the BranchLink address, starting with http:// or https://', false);
  // Ask for access to the 3CX web client only. Must run inside the click.
  const granted = await chrome.permissions.request({ origins: [`${pbxOrigin}/*`] });
  if (!granted) return setStatus('Access to the 3CX web client was not allowed, so calls cannot be detected.', false);
  await chrome.storage.local.set({ pbxOrigin, branchlinkUrl: bl, reuseTab: $('reuse').checked });
  const r = await chrome.runtime.sendMessage({ type: 'configure', pbxOrigin });
  if (!r?.ok) return setStatus(`Could not start watching 3CX: ${r?.error ?? 'unknown error'}`, false);
  setStatus('Saved. Reload your 3CX web client tab once.');
});

$('test').addEventListener('click', async () => {
  const r = await chrome.runtime.sendMessage({ type: 'incoming', number: '+1 780 555 2217', source: 'test', test: true });
  if (r?.ok) setStatus('Opened BranchLink with a sample number.');
  else setStatus(r?.error ?? 'Test failed.', false);
  renderLog();
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.log) renderLog();
  if (changes.debugLog) renderDebug();
  if (changes.connected || changes.pbxOrigin) renderConnection();
});

load();
