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

async function load() {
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
});

load();
