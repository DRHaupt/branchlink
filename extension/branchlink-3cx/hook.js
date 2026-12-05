// Runs inside the 3CX web client page (main world). Passes the text of anything
// 3CX shows or exchanges about calls to content.js, which decides what counts.
// Nothing is changed: every original call goes through exactly as 3CX intended.
(() => {
  if (window.__branchlink3cxHooked) return;
  window.__branchlink3cxHooked = true;

  const send = (kind, text) => {
    try {
      window.postMessage({ __branchlink3cx: true, kind, text: String(text ?? '').slice(0, 2000) }, window.location.origin);
    } catch {
      /* never interfere with 3CX */
    }
  };
  const asText = (v) => {
    if (typeof v === 'string') return v;
    try {
      return JSON.stringify(v);
    } catch {
      return '';
    }
  };

  // 1. Page notifications: new Notification(...)
  const Original = window.Notification;
  if (typeof Original === 'function') {
    const Wrapped = function Notification(title, options) {
      send('notification', `${title ?? ''} ${options?.body ?? ''}`);
      return new Original(title, options);
    };
    Wrapped.prototype = Original.prototype;
    Object.defineProperty(Wrapped, 'permission', { get: () => Original.permission });
    Object.defineProperty(Wrapped, 'maxActions', { get: () => Original.maxActions });
    Wrapped.requestPermission = (...args) => Original.requestPermission(...args);
    window.Notification = Wrapped;
  }

  // 2. Notifications with buttons (Answer / Decline) shown from the page via the service worker.
  const regProto = window.ServiceWorkerRegistration && window.ServiceWorkerRegistration.prototype;
  if (regProto && typeof regProto.showNotification === 'function') {
    const show = regProto.showNotification;
    regProto.showNotification = function (title, options) {
      send('notification', `${title ?? ''} ${options?.body ?? ''}`);
      return show.call(this, title, options);
    };
  }

  // 3. Messages between the page and 3CX's service worker, in both directions.
  const swProto = window.ServiceWorker && window.ServiceWorker.prototype;
  if (swProto && typeof swProto.postMessage === 'function') {
    const post = swProto.postMessage;
    swProto.postMessage = function (message, ...rest) {
      send('worker-message', asText(message));
      return post.call(this, message, ...rest);
    };
  }
  try {
    navigator.serviceWorker?.addEventListener('message', (e) => send('worker-message', asText(e.data)));
  } catch {
    /* no service worker support */
  }
})();
