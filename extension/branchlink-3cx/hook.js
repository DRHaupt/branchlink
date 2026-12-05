// Runs inside the 3CX web client page. When 3CX shows a desktop notification
// (it does for incoming calls), pass its text to content.js. Nothing else changes:
// the original notification is still shown exactly as 3CX intended.
(() => {
  if (window.__branchlink3cxHooked) return;
  window.__branchlink3cxHooked = true;

  const send = (title, options, kind) => {
    try {
      const text = `${title ?? ''} ${options?.body ?? ''}`;
      window.postMessage({ __branchlink3cx: true, kind, text }, window.location.origin);
    } catch {
      /* never interfere with 3CX */
    }
  };

  const Original = window.Notification;
  if (typeof Original === 'function') {
    const Wrapped = function Notification(title, options) {
      send(title, options, 'notification');
      return new Original(title, options);
    };
    Wrapped.prototype = Original.prototype;
    Object.defineProperty(Wrapped, 'permission', { get: () => Original.permission });
    Object.defineProperty(Wrapped, 'maxActions', { get: () => Original.maxActions });
    Wrapped.requestPermission = (...args) => Original.requestPermission(...args);
    window.Notification = Wrapped;
  }

  const proto = window.ServiceWorkerRegistration && window.ServiceWorkerRegistration.prototype;
  if (proto && typeof proto.showNotification === 'function') {
    const show = proto.showNotification;
    proto.showNotification = function (title, options) {
      send(title, options, 'notification');
      return show.call(this, title, options);
    };
  }
})();
