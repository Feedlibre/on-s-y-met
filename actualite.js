// Fil d'Actualité (5 décembre 2026), pour la version en ligne : lit actualite.json, refait toutes les 3 heures par GitHub Actions.
// L'écran Actualité montre ce fil dès qu'il arrive, sinon le dernier fil reçu, sinon la liste écrite dans l'écran.
(function () {
  if (!window.fetch || !window.JSON) return;
  fetch('actualite.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || !j.articles || !j.articles.length) return;
    var a = [];
    for (var i = 0; i < j.articles.length; i++) {
      var x = j.articles[i];
      if (x && /^https?:\/\//.test(x.url) && x.titre) a.push({ source: String(x.source || ''), date: String(x.date || ''), titre: String(x.titre), url: String(x.url), chapo: String(x.chapo || '') });
    }
    if (!a.length) return;
    window.osmActualite = a;
    try { localStorage.setItem('osm-actualite', JSON.stringify(a)); } catch (e) {}
    try { window.dispatchEvent(new Event('osm-actualite')); } catch (e) {}
  }).catch(function () {});
})();
