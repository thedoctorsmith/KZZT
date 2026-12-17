/* Applique le thème choisi avant le premier rendu (évite un flash de couleur).
   Fichier séparé plutôt qu'un script inline : compatible avec la Content-Security-Policy. */
try {
  var t = localStorage.getItem('kzzt_theme') || 'matrix';
  document.documentElement.setAttribute('data-theme', t);
  var c = {
    'matrix': '#00f59b',
    'cyber-cyan': '#00e5ff',
    'neon-violet': '#d946ef',
    'blood-protocol': '#ff1a53',
    'solar-gold': '#fbbf24',
    'quantum-blue': '#38bdf8'
  };
  var rgb = {
    'matrix': '0, 245, 155',
    'cyber-cyan': '0, 229, 255',
    'neon-violet': '217, 70, 239',
    'blood-protocol': '255, 26, 83',
    'solar-gold': '251, 191, 36',
    'quantum-blue': '56, 189, 248'
  };
  if (c[t]) {
    document.documentElement.style.setProperty('--theme-color', c[t]);
    document.documentElement.style.setProperty('--theme-color-rgb', rgb[t]);
  }
} catch (e) {}

/* Page de l'app gardée en cache après un déploiement (app de bureau : boucle « mise à jour disponible ») :
   la page à jour est redemandée au serveur, ce qui remplace aussi l'ancienne dans le cache ; si elle
   charge un autre code, on repart une fois sur la nouvelle. Ce fichier est toujours revalidé, lui. */
try {
  fetch(location.href, { cache: 'reload', credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.text() : ''; })
    .then(function (html) {
      var fresh = html.match(/\/assets\/index-[\w-]+\.js/);
      var current = document.querySelector('script[src*="/assets/index-"]');
      if (!fresh || !current || current.getAttribute('src') === fresh[0]) return;
      if (sessionStorage.getItem('kzzt_stale_page') === fresh[0]) return; // jamais en boucle
      sessionStorage.setItem('kzzt_stale_page', fresh[0]);
      // App de bureau : redémarrage plutôt que rechargement (sons muets après un rechargement sur Mac)
      var tauri = window.__TAURI_INTERNALS__;
      if (tauri && tauri.invoke) {
        tauri.invoke('plugin:process|restart').catch(function () { location.reload(); });
      } else {
        location.reload();
      }
    })
    .catch(function () {});
} catch (e) {}
