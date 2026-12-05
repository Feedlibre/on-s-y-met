// Abonnement aux rappels (5 décembre 2026), pour la version en ligne seulement.
// Les écrans demandent l'autorisation (« Activer les rappels ») : ce script ajoute l'abonnement du téléphone
// une fois l'autorisation donnée. Pendant l'essai, l'abonnement s'affiche une fois, à copier pour l'envoi depuis le Mac.
// Pour le revoir : ouvrir l'adresse de l'appli suivie de #abonnement.
(function () {
  var CLE = 'BJfN4LwdTa2zOpBNEZ3NVbEgeq-nP2_ptKosqbLvg2LlSjREvZfNBb1IHCp-syBW_cU-yiznCip8ComXFadkVZI';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.isSecureContext) return;
  var enreg = navigator.serviceWorker.register('sw.js');

  function octets(s) {
    var b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    var a = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  }

  function abonner(montrer) {
    return enreg.then(function (r) {
      return r.pushManager.getSubscription().then(function (s) {
        return s || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(CLE) });
      });
    }).then(function (s) {
      var j = JSON.stringify(s), avant = null;
      try { avant = localStorage.getItem('osm-abonnement'); localStorage.setItem('osm-abonnement', j); } catch (x) {}
      if (montrer || avant !== j) afficher(j);
    }).catch(function (x) { console.warn('Rappels : abonnement impossible', x); });
  }

  if (window.Notification && Notification.requestPermission) {
    var demander = Notification.requestPermission.bind(Notification);
    Notification.requestPermission = function (cb) {
      return demander().then(function (q) { if (q === 'granted') abonner(false); if (cb) cb(q); return q; });
    };
    if (Notification.permission === 'granted') abonner(location.hash === '#abonnement');
  }

  function afficher(j) {
    var v = document.createElement('div');
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-label', 'Essai des rappels');
    v.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;justify-content:flex-end;background:rgba(16,49,43,.62);font-family:inherit';
    v.innerHTML = '<div style="display:flex;flex-direction:column;gap:12px;padding:24px 20px calc(24px + env(safe-area-inset-bottom,0px));border-radius:28px 28px 0 0;background:#FFFFFF;color:#10312B">'
      + '<p style="margin:0;font-weight:800;font-size:22px">Essai des rappels</p>'
      + '<p style="margin:0;font-size:15px;line-height:1.4">Ce téléphone est abonné. Copie ce texte pour l’essai d’envoi depuis le Mac.</p>'
      + '<textarea readonly rows="5" style="box-sizing:border-box;width:100%;padding:12px 16px;border:0;border-radius:20px;background:#E6F3EA;color:#10312B;font:13px/1.35 ui-monospace,monospace;resize:none"></textarea>'
      + '<div style="display:flex;gap:8px"><button type="button" data-copier style="flex:1;min-height:50px;border:0;border-radius:999px;background:#10312B;color:#FFFFFF;font:600 16px inherit;font-family:inherit">Copier</button>'
      + '<button type="button" data-fermer style="flex:1;min-height:50px;border:0;border-radius:999px;background:#E6F3EA;color:#10312B;font:600 16px inherit;font-family:inherit">Fermer</button></div></div>';
    var t = v.querySelector('textarea'); t.value = j;
    v.querySelector('[data-fermer]').onclick = function () { v.remove(); };
    v.querySelector('[data-copier]').onclick = function (e) {
      var b = e.currentTarget;
      var fait = function () { b.textContent = 'Copié'; };
      try { navigator.clipboard.writeText(j).then(fait, function () { t.focus(); t.select(); }); } catch (x) { t.focus(); t.select(); }
    };
    (document.body || document.documentElement).appendChild(v);
  }
})();
