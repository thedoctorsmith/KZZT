/**
 * Opens an external link safely, everywhere:
 * - Tauri desktop (macOS / Windows / Linux): uses `@tauri-apps/plugin-opener`
 *   (official Tauri v2 plugin) to open the OS default browser.
 * - Regular web browser: uses `window.open(url, '_blank', 'noopener,noreferrer')`.
 */
export async function openExternalUrl(
  url: string,
  e?: React.MouseEvent | MouseEvent,
): Promise<void> {
  if (e) {
    try {
      e.preventDefault();
      e.stopPropagation();
    } catch {}
  }

  if (!url) return;

  const trimmed = url.trim();
  // steam://run/<id>: launches a game in the Steam client ("Lancer" button of games in common)
  const isSteamRun = /^steam:\/\/run\/\d+$/.test(trimmed);
  if (!isSteamRun && !trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    console.warn('[openExternalUrl] Protocole refusé pour des raisons de sécurité:', trimmed);
    return;
  }

  // Tauri desktop (macOS / Windows / Linux)
  const isTauri =
    typeof window !== 'undefined' &&
    Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__);

  if (isTauri) {
    // Official Tauri 2 Opener plugin (limited to http/https URLs by the capabilities)
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(trimmed);
      return;
    } catch (openerErr) {
      console.warn('[openExternalUrl] Plugin opener a échoué, repli navigateur:', openerErr);
    }
  }

  // 2. Environnement Web classique
  if (isSteamRun) {
    // The browser hands the link to the Steam client without leaving the page (no empty tab)
    window.location.href = trimmed;
    return;
  }
  try {
    const win = window.open(trimmed, '_blank', 'noopener,noreferrer');
    if (!win || win.closed || typeof win.closed === 'undefined') {
      const a = document.createElement('a');
      a.href = trimmed;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      // Flagged so the global link interception (App.tsx) does not reopen it in a loop
      a.dataset.kzztOpened = '1';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  } catch (err) {
    console.error("[openExternalUrl] Erreur lors de l'ouverture du lien:", err);
  }
}
