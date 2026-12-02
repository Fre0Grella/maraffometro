/*
 * Push handlers, pulled into the generated service worker by Workbox
 * (`importScripts` in vite.config.ts). The Worker sends { title, body, tag,
 * url }; see backend/src/services/push.ts.
 */
self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data.json();
  } catch {
    message = { title: "Maraffometro", body: event.data ? event.data.text() : "", url: "/" };
  }
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      // A later message about the same search replaces this one, and still rings.
      tag: message.tag,
      renotify: Boolean(message.tag),
      icon: "/pwa-192.png",
      lang: "it",
      data: { url: message.url || "/" },
    }),
  );
});

/** Opens the page the notification is about: in the app if it's open, else in a new window. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const app = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (app) {
        await app.focus();
        // The app routes it itself (App.vue), so a match being scored isn't reloaded.
        app.postMessage({ type: "open", url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
