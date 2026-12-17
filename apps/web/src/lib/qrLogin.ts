import { API_BASE_URL, fetchWithAuth } from './api';
import { APP_PATH } from './navStorage';
import i18n from '../i18n';

/**
 * QR code sign-in (Steam style). The computer shows a QR containing
 * "https://<domain>/app/qr#<code>"; an already signed-in phone reads it (camera or
 * built-in reader) and approves. See apps/api/src/services/qr-login.service.ts.
 */

const CODE = /^[A-Za-z0-9_-]{43}$/;
const PENDING_KEY = 'kzzt_qr_login_code';
export const QR_SCANNER_EVENT = 'kzzt:qr-scanner';

/** Link opened from the camera: keep the code for after sign-in, and clean up the URL. */
export function captureQrLinkFromUrl(): void {
  if (window.location.pathname !== `${APP_PATH}/qr`) return;
  const code = window.location.hash.slice(1);
  if (CODE.test(code)) {
    try {
      sessionStorage.setItem(PENDING_KEY, code);
    } catch {}
    // Tells the computer ("Code scanné") and extends the code, giving time to sign in here
    void fetch(`${API_BASE_URL}/api/auth/qr/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    }).catch(() => {});
  }
  window.history.replaceState({}, document.title, APP_PATH);
}

/** Is a code waiting for a sign-in on this device? (without consuming it) */
export function hasPendingQrCode(): boolean {
  try {
    return CODE.test(sessionStorage.getItem(PENDING_KEY) ?? '');
  } catch {
    return false;
  }
}

/** Code waiting for approval (read only once). */
export function takePendingQrCode(): string | null {
  try {
    const code = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    return code && CODE.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** Code inside a QR read by the camera, if it really is a KZZT sign-in code. */
export function parseQrLoginText(text: string): string | null {
  try {
    const url = new URL(text.trim());
    const trusted = url.origin === window.location.origin;
    const code = url.hash.slice(1);
    return trusted && url.pathname === `${APP_PATH}/qr` && CODE.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** Opens the QR reader (settings button). */
export function openQrScanner(): void {
  window.dispatchEvent(new Event(QR_SCANNER_EVENT));
}

const isDesktopApp = () =>
  typeof window !== 'undefined' &&
  Boolean((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__);

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || i18n.t('qrLogin.couldNotConnectToThe'));
  return data as T;
}

// ── Computer side (not signed in yet) ──

export interface QrLoginTicket {
  pollToken: string;
  expiresAt: string;
  qrImage: string;
}

export async function startQrLogin(): Promise<QrLoginTicket> {
  const res = await fetch(`${API_BASE_URL}/api/auth/qr/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client: isDesktopApp() ? 'desktop' : 'browser' }),
  });
  return json(res);
}

export type QrPollResult =
  | { status: 'pending' | 'scanned' | 'refused' | 'expired' }
  | { status: 'approved'; user: any; accessToken: string };

export async function pollQrLogin(pollToken: string): Promise<QrPollResult> {
  // credentials: the session cookie is set on approval
  const res = await fetch(`${API_BASE_URL}/api/auth/qr/poll`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pollToken }),
  });
  return json(res);
}

// ── Phone side (already signed in) ──

export interface QrLoginRequestInfo {
  device: string;
  ip: string;
  createdAt: string;
}

export async function scanQrLogin(code: string): Promise<QrLoginRequestInfo> {
  const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/qr/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  return json(res);
}

export async function decideQrLogin(code: string, approve: boolean): Promise<void> {
  const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/qr/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, approve }),
  });
  await json(res);
}
