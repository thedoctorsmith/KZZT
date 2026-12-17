import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Lock } from 'lucide-react';
import {
  AVATAR_FRAME_IDS,
  AVATAR_FRAMES,
  PROFILE_PLATE_IDS,
  PROFILE_PLATES,
  SKIN_COLOR_IDS,
  SKIN_COLORS,
  SKIN_WINS_PER_OPPONENT_PER_DAY,
  skinWinsMissing,
  wornSkins,
  type MyCosmetics,
  type ProfileCosmetics,
  type SkinItem,
} from '@kzzt/shared';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, fetchWithAuth, getAvatarUrl, getErrorMessage } from '../lib/api';
import { setCosmetics } from '../lib/cosmetics';
import { AvatarFrame } from './AvatarFrame';
import { ProfileBanner, ProfilePlate } from './ProfilePlate';
import { useTranslation } from 'react-i18next';
import i18n, { label } from '../i18n';

const NONE: ProfileCosmetics = { frame: null, frameColor: null, plate: null, plateColor: null };

type SkinTab = 'frame' | 'plate';
const SKIN_TABS: { id: SkinTab; label: string }[] = [
  {
    id: 'frame',
    get label() {
      return i18n.t('skinSettings.outline');
    },
  },
  {
    id: 'plate',
    get label() {
      return i18n.t('skinSettings.scenery');
    },
  },
];

function choiceClass(active: boolean) {
  return active
    ? 'bg-[#00f59b]/15 border-[#00f59b]'
    : 'bg-[#141622] border-[#262a39] hover:border-[#2e3449] hover:bg-[#1e2230]';
}

/** A skin's name and, if locked, the progress. */
function SkinName({
  item,
  active,
  wins,
}: {
  item: SkinItem | null;
  active: boolean;
  wins: number;
}) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-col items-center gap-0.5 max-w-full">
      <span
        className={`font-mono text-[11px] truncate max-w-full ${active ? 'text-[#00f59b] font-bold' : 'text-white'}`}
      >
        {item ? label('skin', item.name) : t('skinSettings.none')}
      </span>
      {item && skinWinsMissing(item, wins) > 0 && (
        <span className="font-mono text-[10px] text-[#9ea1b2] flex items-center gap-1">
          <Lock className="w-3 h-3" aria-label={t('skinSettings.locked')} />
          {wins} / {item.wins}
        </span>
      )}
    </span>
  );
}

/** APPARENCE settings tab: profile skins. */
export function SkinSettings() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wins, setWins] = useState(0);
  const [saved, setSaved] = useState<ProfileCosmetics>(NONE);
  const [draft, setDraft] = useState<ProfileCosmetics>(NONE);
  const [tab, setTab] = useState<SkinTab>('frame');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/cosmetics/me`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || i18n.t('skinSettings.couldNotLoadYourSkins'));
        if (cancelled) return;
        const mine = data as MyCosmetics;
        setWins(mine.wins);
        setSaved(mine.cosmetics ?? NONE);
        setDraft(mine.cosmetics ?? NONE);
      } catch (err) {
        if (cancelled) return;
        setLoadFailed(true);
        setError(getErrorMessage(err, i18n.t('skinSettings.couldNotLoadYourSkins')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const changed =
    draft.frame !== saved.frame ||
    draft.plate !== saved.plate ||
    (draft.frame !== null && draft.frameColor !== saved.frameColor) ||
    (draft.plate !== null && draft.plateColor !== saved.plateColor);
  // The palette sets the color of the displayed tab
  const colorKey = tab === 'frame' ? 'frameColor' : 'plateColor';
  // Wins needed to equip this outfit (0: everything is unlocked)
  const winsNeeded = Math.max(
    0,
    ...wornSkins(draft).map((item) => (skinWinsMissing(item, wins) > 0 ? (item.wins ?? 0) : 0)),
  );

  const save = async () => {
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/cosmetics/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('skinSettings.couldNotSave'));
      const mine = data as MyCosmetics;
      setWins(mine.wins);
      setSaved(mine.cosmetics ?? NONE);
      setDraft(mine.cosmetics ?? NONE);
      setCosmetics(user.id, mine.cosmetics);
    } catch (err) {
      setError(getErrorMessage(err, t('skinSettings.couldNotSave')));
    } finally {
      setSaving(false);
    }
  };

  const avatar = (size: string, square: boolean) => (
    <div
      className={`${size} ${square ? '' : 'rounded-full'} overflow-hidden border border-[#00f59b]/50 bg-[#222636] flex items-center justify-center font-['Space_Grotesk'] font-bold text-[#00f59b]`}
    >
      {user?.avatarUrl ? (
        <img src={getAvatarUrl(user.avatarUrl)} alt="" className="w-full h-full object-cover" />
      ) : (
        user?.username.charAt(0).toUpperCase()
      )}
    </div>
  );

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="md:pr-8">
        <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
          {t('userSettingsModal.appearance')}
        </h2>
      </div>

      {error && (
        <div
          role="alert"
          className="p-2.5 bg-rose-500/10 border border-rose-500/40 text-rose-300 text-[11px] font-mono flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 font-mono text-xs text-[#717588]">
          <Loader2 className="w-4 h-4 animate-spin text-[#00f59b]" />
          <span>{t('skinSettings.loading')}</span>
        </div>
      ) : loadFailed ? null : (
        <div className="space-y-5">
          {/* Preview: stays visible while the catalog scrolls (desktop) */}
          <div className="md:sticky md:-top-6 z-[5] bg-[#1a1d29] md:-mx-6 md:px-6 md:pt-6 pb-4 md:-mt-6 border-b border-[#262a39] space-y-3">
            {/* Row as it appears in the friend list */}
            <div className="group relative isolate flex items-center gap-3 p-3.5 bg-[#1a1d29] border border-[#2c3144]">
              <ProfilePlate cosmetics={draft} animated />
              <div className="relative w-10 h-10 shrink-0 text-sm">
                {avatar('w-10 h-10', false)}
                <AvatarFrame cosmetics={draft} />
              </div>
              <span className="min-w-0 font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate">
                {user?.username}
              </span>
            </div>
            {/* Top of the card */}
            <div className="bg-[#141622] border border-[#262a39]">
              <div
                className={`relative isolate h-20 border-b border-[#262a39] ${draft.plate ? 'bg-[#10121b]' : 'arena-card-grid'}`}
              >
                <ProfileBanner cosmetics={draft} />
              </div>
              <div className="px-6 pb-4 flex items-end gap-6">
                <div className="relative -mt-9 w-20 h-20 shrink-0 text-2xl">
                  {avatar('w-20 h-20', true)}
                  <AvatarFrame cosmetics={draft} square />
                </div>
                <span className="hidden sm:block flex-1 min-w-0 font-['Space_Grotesk'] font-bold text-xl text-white uppercase truncate">
                  {user?.username}
                </span>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || !changed || winsNeeded > 0}
                  className="ml-auto w-[150px] shrink-0 clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase whitespace-nowrap px-2 py-2.5 transition-all neon-glow disabled:opacity-40 disabled:pointer-events-none cursor-pointer flex items-center justify-center gap-2"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {winsNeeded > 0 && <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>
                    {saving
                      ? t('profileSettingsTab.saving')
                      : winsNeeded > 0
                        ? t('skinSettings.wins', { wins, winsNeeded })
                        : t('skinSettings.save')}
                  </span>
                </button>
              </div>
            </div>

            {/* Choice: the tab, and the color of what it sets */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="flex gap-1" role="tablist" aria-label={t('skinSettings.skins')}>
                {SKIN_TABS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={`px-2.5 py-1.5 font-mono text-[11px] uppercase border transition cursor-pointer ${
                      tab === id
                        ? 'bg-[#00f59b]/15 border-[#00f59b] text-[#00f59b] font-bold'
                        : 'bg-[#141622] border-[#262a39] text-[#85899c] hover:text-white hover:border-[#2e3449]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div
                role="group"
                aria-label={
                  tab === 'frame' ? t('skinSettings.outlineColor') : t('skinSettings.sceneryColor')
                }
                className={`flex items-center gap-1 transition ${draft[tab] ? '' : 'opacity-35'}`}
              >
                <button
                  type="button"
                  disabled={!draft[tab]}
                  aria-pressed={draft[colorKey] === null}
                  onClick={() => setDraft((d) => ({ ...d, [colorKey]: null }))}
                  className={`px-2 h-6 font-mono text-[10px] uppercase border transition cursor-pointer disabled:cursor-default ${
                    draft[colorKey] === null
                      ? 'border-white text-white'
                      : 'border-[#262a39] text-[#85899c] enabled:hover:text-white'
                  }`}
                >
                  {t('skinSettings.original')}
                </button>
                {SKIN_COLOR_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    disabled={!draft[tab]}
                    aria-label={label('skinColor', id)}
                    title={label('skinColor', id)}
                    aria-pressed={draft[colorKey] === id}
                    onClick={() => setDraft((d) => ({ ...d, [colorKey]: id }))}
                    className={`w-6 h-6 border-2 transition cursor-pointer disabled:cursor-default ${draft[colorKey] === id ? 'border-white' : 'border-transparent enabled:hover:border-[#5c6074]'}`}
                    style={{ background: SKIN_COLORS[id][0] }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            {tab === 'frame' ? (
              <div className="grid grid-cols-3 md:grid-cols-5 gap-1.5">
                {[null, ...AVATAR_FRAME_IDS].map((id) => (
                  <button
                    key={id ?? 'none'}
                    type="button"
                    aria-pressed={draft.frame === id}
                    onClick={() => setDraft((d) => ({ ...d, frame: id }))}
                    className={`group min-w-0 px-1 pt-5 pb-2 border flex flex-col items-center gap-3.5 transition cursor-pointer ${choiceClass(draft.frame === id)}`}
                  >
                    <span className="relative block w-10 h-10 text-sm">
                      {avatar('w-10 h-10', false)}
                      {id && (
                        <AvatarFrame
                          cosmetics={{ ...NONE, frame: id, frameColor: draft.frameColor }}
                        />
                      )}
                    </span>
                    <SkinName
                      item={id ? AVATAR_FRAMES[id] : null}
                      active={draft.frame === id}
                      wins={wins}
                    />
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {[null, ...PROFILE_PLATE_IDS].map((id) => (
                  <button
                    key={id ?? 'none'}
                    type="button"
                    aria-pressed={draft.plate === id}
                    onClick={() => setDraft((d) => ({ ...d, plate: id }))}
                    className={`group min-w-0 p-1.5 border flex flex-col items-center gap-2 transition cursor-pointer ${choiceClass(draft.plate === id)}`}
                  >
                    <span className="relative isolate block w-full aspect-[4/1] bg-[#1a1d29]">
                      {id && (
                        <ProfileBanner
                          cosmetics={{ ...NONE, plate: id, plateColor: draft.plateColor }}
                          tile
                        />
                      )}
                    </span>
                    <SkinName
                      item={id ? PROFILE_PLATES[id] : null}
                      active={draft.plate === id}
                      wins={wins}
                    />
                  </button>
                ))}
              </div>
            )}
            <p className="font-mono text-[11px] text-[#717588] mt-2">
              {t('skinSettings.lockedSkinsAreWonIn')}
              {SKIN_WINS_PER_OPPONENT_PER_DAY} {t('skinSettings.winsCountedPerDayAgainst')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
