import { useState } from 'react';
import { AlertCircle, Link2, Loader2, RefreshCw, Unlink } from 'lucide-react';
import type { SteamMe } from '@kzzt/shared';
import { steamRequest, useSteam } from '../context/SteamContext';
import { getMediaUrl } from '../lib/api';
import { openExternalUrl } from '../lib/openExternal';
import { CyberCheckbox } from './CyberCheckbox';
import { useTranslation } from 'react-i18next';

const BUTTON =
  'self-start sm:self-center px-3 py-1.5 bg-[#1a1d29] hover:bg-[#00f59b] hover:text-black border border-[#2c3144] hover:border-[#00f59b] text-[#00f59b] font-mono text-xs font-bold uppercase transition cursor-pointer clip-chamfer-xs flex items-center gap-1.5 shrink-0 disabled:opacity-40 disabled:pointer-events-none';
const LABEL = 'text-[#717588] text-[11px] block uppercase tracking-wider';

interface Shares {
  shareLibrary: boolean;
  sharePlaying: boolean;
}

function SteamShareChoices({
  value,
  onChange,
}: {
  value: Shares;
  onChange: (patch: Partial<Shares>) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <CyberCheckbox checked={value.shareLibrary} onChange={(v) => onChange({ shareLibrary: v })}>
        <span className="font-mono text-xs text-[#cfd2de]">
          {t('steamSettings.shareMyLibraryWithMy')}
        </span>
      </CyberCheckbox>
      <CyberCheckbox checked={value.sharePlaying} onChange={(v) => onChange({ sharePlaying: v })}>
        <span className="font-mono text-xs text-[#cfd2de]">
          {t('steamSettings.showTheGameIAm')}
        </span>
      </CyberCheckbox>
    </div>
  );
}

/** "Steam" settings tab: account linking and sharing settings. */
export function SteamSettings() {
  const { t } = useTranslation();
  const { me, setMe } = useSteam();
  const [busy, setBusy] = useState<null | 'link' | 'refresh' | 'unlink' | 'settings'>(null);
  const [waitingLink, setWaitingLink] = useState(false);
  // Choices made before linking: nothing is ticked in advance
  const [shares, setShares] = useState({ shareLibrary: false, sharePlaying: false });
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<SteamMe | void>) => {
    setBusy(kind);
    setError(null);
    try {
      const next = await action();
      if (next) setMe(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('steamSettings.steamActionFailed'));
    } finally {
      setBusy(null);
    }
  };

  const startLink = () =>
    run('link', async () => {
      const { url } = await steamRequest<{ url: string }>('/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(shares),
      });
      // Steam page opened in the browser; the app updates itself at the end (socket)
      await openExternalUrl(url);
      setWaitingLink(true);
    });

  const saveSettings = (patch: { shareLibrary?: boolean; sharePlaying?: boolean }) =>
    run('settings', () =>
      steamRequest<SteamMe>('/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }),
    );

  const account = me?.account;

  return (
    <div className="max-w-xl space-y-6 animate-in fade-in duration-200">
      <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
        Steam
      </h2>

      {error && (
        <div className="flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!me ? (
        <Loader2 className="w-5 h-5 text-[#00f59b] animate-spin" />
      ) : !me.enabled ? (
        <p className="font-mono text-xs text-[#9ea1b2]">
          {t('steamSettings.steamLinkingIsNotAvailable')}
        </p>
      ) : !account ? (
        <div className="font-mono text-xs border-y border-[#262a39] py-4 space-y-4">
          <div className="space-y-0.5">
            <span className={LABEL}>{t('steamSettings.steamAccount')}</span>
            <span className="text-[#9ea1b2] block">
              {waitingLink
                ? t('steamSettings.finishSigningInOnThe')
                : t('steamSettings.showWhatYouPlayAnd')}
            </span>
          </div>
          <SteamShareChoices
            value={shares}
            onChange={(patch) => setShares((prev) => ({ ...prev, ...patch }))}
          />
          <button type="button" onClick={startLink} disabled={busy !== null} className={BUTTON}>
            {busy === 'link' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Link2 className="w-3.5 h-3.5" />
            )}
            <span>
              {waitingLink ? t('steamSettings.reopenSteam') : t('steamSettings.linkMyAccount')}
            </span>
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-1 font-mono text-xs divide-y divide-[#262a39] border-y border-[#262a39] py-1">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between py-3 gap-3">
              <div className="min-w-0 flex-1 flex items-center gap-3">
                {account.avatarUrl && (
                  <img
                    src={getMediaUrl(account.avatarUrl)}
                    alt=""
                    className="w-9 h-9 rounded-full border border-[#2c3144]"
                  />
                )}
                <div className="min-w-0 space-y-0.5">
                  <span className={LABEL}>{t('steamSettings.steamAccount')}</span>
                  <span className="text-white font-semibold block text-sm truncate">
                    {account.personaName}
                  </span>
                </div>
              </div>
              {confirmUnlink ? (
                <div className="flex gap-2 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() =>
                      run('unlink', () =>
                        steamRequest<SteamMe>('/link', { method: 'DELETE' }),
                      ).then(() => setConfirmUnlink(false))
                    }
                    disabled={busy !== null}
                    className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500 hover:text-black border border-rose-500/40 text-rose-400 font-mono text-xs font-bold uppercase transition cursor-pointer clip-chamfer-xs flex items-center gap-1.5 disabled:opacity-40"
                  >
                    {busy === 'unlink' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Unlink className="w-3.5 h-3.5" />
                    )}
                    <span>{t('accountSettingsTab.confirm')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmUnlink(false)}
                    className="px-3 py-1.5 text-[#85899c] hover:text-white font-mono text-xs uppercase cursor-pointer"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmUnlink(true)}
                  className="self-start sm:self-center px-3 py-1.5 text-[#85899c] hover:text-rose-400 font-mono text-xs uppercase transition cursor-pointer flex items-center gap-1.5"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>{t('steamSettings.unlink')}</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between py-3 gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <span className={LABEL}>{t('steamSettings.library')}</span>
                {!account.shareLibrary ? (
                  <span className="text-[#9ea1b2] block">
                    {t('steamSettings.sharingOffYourGameList')}
                  </span>
                ) : account.libraryStatus === 'private' ? (
                  <span className="text-amber-400 block">
                    {t('steamSettings.steamHidesYourGamesIn')}
                  </span>
                ) : (
                  <span className="text-[#9ea1b2] block">
                    {account.libraryStatus === 'pending'
                      ? t('steamSettings.reading')
                      : t('steamSettings.games', { count: account.gameCount })}
                  </span>
                )}
              </div>
              {account.shareLibrary && (
                <button
                  type="button"
                  onClick={() =>
                    run('refresh', () => steamRequest<SteamMe>('/refresh', { method: 'POST' }))
                  }
                  disabled={busy !== null}
                  className={BUTTON}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${busy === 'refresh' ? 'animate-spin' : ''}`}
                  />
                  <span>{t('steamSettings.refresh')}</span>
                </button>
              )}
            </div>
          </div>

          <SteamShareChoices value={account} onChange={saveSettings} />
        </>
      )}
    </div>
  );
}
