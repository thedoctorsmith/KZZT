import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Gamepad2, Loader2, Play, X } from 'lucide-react';
import type { Server, SteamCommonGames } from '@kzzt/shared';
import { formatPlaytime, steamRequest, useSteam } from '../context/SteamContext';
import { getAvatarUrl } from '../lib/api';
import { openExternalUrl } from '../lib/openExternal';
import { useTranslation } from 'react-i18next';

/** "On a quoi en commun ?": Steam games owned by several server members. */
export function SteamCommonGamesModal({
  server,
  onClose,
  onOpenSettings,
}: {
  server: Server;
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const { t } = useTranslation();
  const { me } = useSteam();
  const [data, setData] = useState<SteamCommonGames | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    steamRequest<SteamCommonGames>(`/servers/${server.id}/common`)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [server.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const members = new Map((server.members ?? []).map((m) => [m.userId, m.user]));
  const notShared =
    me?.enabled && (!me.account || !me.account.shareLibrary || me.account.libraryStatus !== 'ok');

  return createPortal(
    <div
      className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[calc(100vh-2rem)] flex flex-col bg-[#181a24] border border-[#2c3144] shadow-[0_25px_70px_rgba(0,0,0,0.85)] animate-modal-content"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="steam-common-title"
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-[#717588] hover:text-white transition p-1 cursor-pointer"
          aria-label={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="px-6 pt-6 pb-4 flex items-center gap-2.5">
          <Gamepad2 className="w-5 h-5 text-[#00f59b]" />
          <div className="min-w-0">
            <h2
              id="steam-common-title"
              className="font-['Space_Grotesk'] text-base font-bold text-white uppercase tracking-wider"
            >
              {t('app.gamesInCommon')}
            </h2>
            {data && (
              <p className="font-mono text-[11px] text-[#717588]">
                {t('steamCommonGames.sharing', {
                  count: data.sharingCount,
                  total: server.members?.length ?? 0,
                })}
              </p>
            )}
          </div>
        </div>

        <div className="px-6 pb-6 overflow-y-auto space-y-3">
          {notShared && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full text-left font-mono text-[11px] text-[#9ea1b2] hover:text-white border border-[#262a39] hover:border-[#00f59b] p-3 transition cursor-pointer"
            >
              {t('steamCommonGamesModal.yourGamesAreNotCounted')}{' '}
              <span className="text-[#00f59b]">{t('steamCommonGamesModal.settingsSteam')}</span>
            </button>
          )}

          {error ? (
            <div className="flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : !data ? (
            <Loader2 className="w-5 h-5 text-[#00f59b] animate-spin" />
          ) : data.games.length === 0 ? (
            <p className="font-mono text-xs text-[#9ea1b2]">
              {data.sharingCount < 2
                ? t('steamCommonGamesModal.atLeast2MembersWith')
                : t('steamCommonGamesModal.noGamesInCommonYet')}
            </p>
          ) : (
            <ul className="divide-y divide-[#262a39] border-y border-[#262a39]">
              {data.games.map((game) => (
                <li key={game.appId} className="py-3 flex items-center gap-3">
                  {game.iconUrl ? (
                    <img
                      src={getAvatarUrl(game.iconUrl)}
                      alt=""
                      className="w-8 h-8 shrink-0 border border-[#2c3144]"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-8 h-8 shrink-0 border border-[#2c3144] bg-[#141622]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-['Space_Grotesk'] font-bold text-sm text-white truncate">
                      {game.name}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                      {game.owners.map((o) => {
                        const u = members.get(o.userId);
                        if (!u) return null;
                        return (
                          <span
                            key={o.userId}
                            className="flex items-center gap-1 font-mono text-[10px] text-[#9ea1b2]"
                            title={`${u.username} · ${formatPlaytime(o.playtimeMinutes)}`}
                          >
                            {u.avatarUrl ? (
                              <img
                                src={getAvatarUrl(u.avatarUrl)}
                                alt=""
                                className="w-3.5 h-3.5 rounded-full object-cover"
                              />
                            ) : null}
                            <span className="uppercase">{u.username}</span>
                            <span className="text-[#585b6a]">
                              {o.playtimeMinutes > 0
                                ? formatPlaytime(o.playtimeMinutes)
                                : t('steamCommonGamesModal.neverPlayed')}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openExternalUrl(`steam://run/${game.appId}`)}
                    className="shrink-0 px-2.5 py-1.5 border border-[#2c3144] hover:border-[#00f59b] text-[#00f59b] hover:bg-[#00f59b] hover:text-black font-mono text-[10px] font-bold uppercase transition cursor-pointer clip-chamfer-xs flex items-center gap-1"
                    title={t('steamCommonGamesModal.launchTheGameInSteam')}
                  >
                    <Play className="w-3 h-3" />
                    <span>{t('steamCommonGamesModal.launch')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
