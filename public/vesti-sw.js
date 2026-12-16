self.addEventListener("push", (event) => {
  const { headline, id, count } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(
      count > 1 ? "Нове вести · " + count : "Право на длану · Вести",
      { body: headline, icon: "/favicon.png", tag: id, data: id },
    ),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data;
  event.waitUntil(self.clients.openWindow("/vesti#" + id));
});
