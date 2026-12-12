// Service worker de On s'y met (5 décembre 2026) : reçoit les rappels et ouvre l'appli au toucher.
// Le message envoyé est un JSON { titre, texte, url }. Sans message, le rappel du dimanche.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { texte: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titre || 'Nouvelle semaine de campagne', {
    body: d.texte || 'Ce qui se passe, et ce que tu peux faire.',
    icon: 'icone-180.png',
    badge: 'badge.png',
    tag: d.tag || 'rappel',
    renotify: true,
    data: { url: d.url || './index.html#Main' }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || './index.html', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (liste) {
    var c = liste[0];
    if (!c) return self.clients.openWindow(url);
    return c.focus().then(function (f) { if (f && f.navigate) return f.navigate(url).catch(function () {}); });
  }));
});
