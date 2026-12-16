// Loaded into the service worker: a click on a deadline reminder opens (or focuses) Havruta at that course.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const route = (event.notification.data && event.notification.data.url) || "#/";
  const scope = self.registration.scope;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(scope)) {
        await w.focus();
        if (w.navigate) await w.navigate(scope + route);
        return;
      }
    }
    await self.clients.openWindow(scope + route);
  })());
});
