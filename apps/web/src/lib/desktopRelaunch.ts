/**
 * Restarts the desktop app. The app's command relaunches KZZT once closed, so it gets its
 * Dock icon back (macOS); an older desktop app does not have it: standard Tauri restart.
 */
export async function relaunchDesktopApp(): Promise<void> {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('relaunch_app');
    return;
  } catch {
    // Command missing (older desktop app): fallback below
  }
  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}
