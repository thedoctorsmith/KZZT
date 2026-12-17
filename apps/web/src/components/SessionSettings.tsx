import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Loader2, LogOut, MonitorSmartphone } from 'lucide-react';
import { API_BASE_URL, fetchWithAuth, getErrorMessage } from '../lib/api';
import i18n from '../i18n';
import { useTranslation } from 'react-i18next';

interface Session {
  id: string;
  device: string;
  signedInAt: string;
  lastUsedAt: string;
  current: boolean;
}

const secondaryButton =
  'px-3.5 py-2 bg-[#171c28] hover:bg-[#202738] border border-[#2f3b54] text-[#a0a3b2] hover:text-white font-mono text-xs transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shrink-0';

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(i18n.language, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * Signed-in devices in Settings > Account & Security: one line per session, each one can be
 * signed out (its sockets are cut at once by the server).
 */
export function SessionSettings() {
  const { t } = useTranslation();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/account/sessions`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSessions(data.sessions);
    } catch (err) {
      setError(getErrorMessage(err, t('sessionSettings.couldNotListTheSigned')));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const signOut = async (target: string | 'others') => {
    setBusy(target);
    setError(null);
    try {
      const res =
        target === 'others'
          ? await fetchWithAuth(`${API_BASE_URL}/api/account/sessions/revoke-others`, {
              method: 'POST',
            })
          : await fetchWithAuth(`${API_BASE_URL}/api/account/sessions/${target}`, {
              method: 'DELETE',
            });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await load();
    } catch (err) {
      setError(getErrorMessage(err, t('sessionSettings.couldNotSignOutThis')));
    } finally {
      setBusy(null);
    }
  };

  const others = sessions?.filter((s) => !s.current).length ?? 0;

  return (
    <div className="space-y-4 pt-6 border-t border-[#262a39]">
      <div className="flex items-center gap-2 border-b border-[#262a39] pb-3">
        <MonitorSmartphone className="w-4 h-4 text-[#00f59b]" />
        <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider">
          {t('sessionSettings.signedInDevices')}
        </h3>
      </div>

      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 font-mono text-xs flex items-center gap-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {sessions === null && !error && (
        <Loader2
          className="w-4 h-4 animate-spin text-[#717588]"
          aria-label={t('sessionSettings.loading')}
        />
      )}

      {sessions && (
        <ul className="font-mono text-xs divide-y divide-[#262a39] border-b border-[#262a39]">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between py-3 gap-3"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <span className="text-white font-semibold block text-sm">
                  {session.device}
                  {session.current && (
                    <span className="text-[#00f59b] font-normal text-xs">
                      {' '}
                      {t('sessionSettings.thisDevice')}
                    </span>
                  )}
                </span>
                <span className="text-[#717588] block">
                  {t('sessionSettings.signedInOn')} {formatDay(session.signedInAt)}
                  {!session.current &&
                    t('sessionSettings.activeOn', { v1: formatDateTime(session.lastUsedAt) })}
                </span>
              </div>
              {!session.current && (
                <button
                  type="button"
                  onClick={() => void signOut(session.id)}
                  disabled={busy !== null}
                  className={`self-start sm:self-center ${secondaryButton}`}
                >
                  {busy === session.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>{t('sessionSettings.signOut')}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {others > 1 && (
        <button
          type="button"
          onClick={() => void signOut('others')}
          disabled={busy !== null}
          className={secondaryButton}
        >
          {busy === 'others' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <LogOut className="w-3.5 h-3.5" />
          )}
          <span>{t('sessionSettings.signOutTheOtherDevices')}</span>
        </button>
      )}
    </div>
  );
}
