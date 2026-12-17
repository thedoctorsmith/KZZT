import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Loader2, Lock, Minus, Pipette, Plus } from 'lucide-react';
import {
  ARENA_BASE_STAT,
  ARENA_BOT_NAME_MAX,
  ARENA_DEFAULT_LOOK,
  ARENA_DEFAULT_STATS,
  ARENA_FREE_POINTS,
  ARENA_LOOK_COLOR_IDS,
  ARENA_LOOK_COLORS,
  ARENA_LOOK_ITEMS,
  ARENA_LOOK_SLOTS,
  ARENA_SKILL_IDS,
  ARENA_STAT_KEYS,
  ARENA_STAT_MAX,
  ARENA_TUNING,
  ArenaBotInputSchema,
  arenaMaxHp,
  arenaPointsLeft,
  type ArenaBot,
  type ArenaLook,
  type ArenaLookColor,
  type ArenaLookItem,
  type ArenaLookSlot,
  type ArenaSkillId,
  type ArenaStats,
} from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth, getErrorMessage } from '../lib/api';
import { ArenaColorPicker } from './ArenaColorPicker';
import { ArenaRobot, arenaBotColor, arenaNameColor } from './ArenaRobot';
import { ArenaRain } from './ArenaStage';
import { useTranslation } from 'react-i18next';
import i18n, { label } from '../i18n';

const STAT_HINTS: Record<keyof ArenaStats, string> = {
  get vitality() {
    return i18n.t('arenaBotSettings.hitPoints');
  },
  get strength() {
    return i18n.t('arenaBotSettings.damageDealt');
  },
  get agility() {
    return i18n.t('arenaBotSettings.dodgeAndCriticalHits');
  },
  speed: 'Nombre d’actions',
};

const STEP_BTN =
  'w-8 h-8 flex items-center justify-center bg-[#202534] border border-[#2c3144] hover:border-[#00f59b] text-white transition cursor-pointer disabled:opacity-30 disabled:pointer-events-none';

const SECTION_TITLE = 'block font-mono text-xs uppercase text-[#85899c] mb-2';

/** Appearance tabs: the color, then each accessory slot. */
type LookTab = 'color' | ArenaLookSlot;
const LOOK_TABS: { id: LookTab; label: string }[] = [
  {
    id: 'color',
    get label() {
      return i18n.t('arenaBotSettings.color');
    },
  },
  ...ARENA_LOOK_SLOTS.map((slot) => ({ id: slot, label: label('arenaLookSlot', slot) })),
];

/** Choice button (accessory, attack): same selected style as the rest of the settings. */
function choiceClass(active: boolean) {
  return active
    ? 'bg-[#00f59b]/15 border-[#00f59b]'
    : 'bg-[#141622] border-[#262a39] hover:border-[#2e3449] hover:bg-[#1e2230]';
}

/** One cell of the record. */
function RecordTile({
  value,
  label,
  highlight,
}: {
  value: string;
  label: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex-1 min-w-0 py-2 bg-[#141622] border border-[#262a39] text-center">
      <div
        className={`font-['Space_Grotesk'] text-2xl font-bold leading-none ${highlight ? 'text-[#00f59b] [text-shadow:0_0_10px_rgba(var(--theme-color-rgb,0,245,155),0.45)]' : 'text-white'}`}
      >
        {value}
      </div>
      <div className="font-mono text-[9px] uppercase tracking-wider text-[#717588] mt-1">
        {label}
      </div>
    </div>
  );
}

/** MON BOT settings tab: the fight bot's card (created automatically by the server). */
export function ArenaBotSettings() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [record, setRecord] = useState<Pick<ArenaBot, 'wins' | 'fights'>>({ wins: 0, fights: 0 });
  const [name, setName] = useState('');
  const [stats, setStats] = useState<ArenaStats>(ARENA_DEFAULT_STATS);
  const [skill, setSkill] = useState<ArenaSkillId | null>(null);
  const [look, setLook] = useState<ArenaLook>(ARENA_DEFAULT_LOOK);
  const [lookTab, setLookTab] = useState<LookTab>('head');
  const [pickerOpen, setPickerOpen] = useState(false);
  // Bot as saved (null: no bot yet): the button only enables after a change
  const [savedBot, setSavedBot] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/arena/bot`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || i18n.t('arenaBotSettings.couldNotLoadYourBot'));
        if (cancelled) return;
        const bot = data.bot as ArenaBot | null;
        if (bot) {
          setName(bot.name);
          setStats(bot.stats);
          setSkill(bot.skill);
          // No color picked: the one derived from the name shows as selected in the palette
          const loaded = bot.look ?? ARENA_DEFAULT_LOOK;
          const look = { ...loaded, color: loaded.color ?? arenaNameColor(bot.name) };
          setLook(look);
          setSavedBot(JSON.stringify({ name: bot.name, stats: bot.stats, skill: bot.skill, look }));
          setRecord({ wins: bot.wins, fights: bot.fights });
        }
      } catch (err) {
        if (!cancelled)
          setError(getErrorMessage(err, i18n.t('arenaBotSettings.couldNotLoadYourBot')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const pointsLeft = arenaPointsLeft(stats);
  const isDirty = JSON.stringify({ name, stats, skill, look }) !== savedBot;
  const changeStat = (key: keyof ArenaStats, delta: number) => {
    setSaved(false);
    setStats((prev) => ({
      ...prev,
      [key]: Math.min(ARENA_STAT_MAX, Math.max(ARENA_BASE_STAT, prev[key] + delta)),
    }));
  };
  const changeLook = (patch: Partial<ArenaLook>) => {
    setSaved(false);
    setLook((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const parsed = ArenaBotInputSchema.safeParse({ name, stats, skill, look });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('arenaBotSettings.incompleteBot'));
      return;
    }
    setSaving(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/arena/bot`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Validation refused: the rule's message, without the technical "body/field" prefix
        const validation =
          data.code === 'FST_ERR_VALIDATION'
            ? String(data.message ?? '').replace(/^body\/\S+\s/, '')
            : '';
        throw new Error(validation || data.error || t('skinSettings.couldNotSave'));
      }
      const bot = data.bot as ArenaBot;
      setName(bot.name);
      setLook(bot.look ?? ARENA_DEFAULT_LOOK);
      setSavedBot(
        JSON.stringify({ name: bot.name, stats, skill, look: bot.look ?? ARENA_DEFAULT_LOOK }),
      );
      setRecord({ wins: bot.wins, fights: bot.fights });
      setSaved(true);
    } catch (err) {
      setError(getErrorMessage(err, t('skinSettings.couldNotSave')));
    } finally {
      setSaving(false);
    }
  };

  const maxHp = arenaMaxHp({ level: 1, stats });
  const damage = Math.round(
    ARENA_TUNING.baseDamage + stats.strength * ARENA_TUNING.damagePerStrength,
  );
  const winRate = record.fights > 0 ? Math.round((record.wins / record.fights) * 100) : 0;
  const customColor = look.color?.startsWith('#') ? look.color : null;
  const previewName = name.trim() || 'BOT';

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="md:pr-8">
        <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
          {t('userSettingsModal.myBot')}
        </h2>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 font-mono text-xs text-[#717588]">
          <Loader2 className="w-4 h-4 animate-spin text-[#00f59b]" />
          <span>{t('arenaBotSettings.loadingTheBot')}</span>
        </div>
      ) : (
        <form onSubmit={handleSave} className="flex flex-col md:flex-row md:items-start gap-5">
          {/* ── Card: stays visible while the settings scroll ── */}
          <div className="md:w-[176px] shrink-0 md:sticky md:top-0 space-y-3">
            <div className="relative h-[200px] bg-[#151821] border border-[#262a39] overflow-hidden">
              <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b]/60 to-transparent" />
              <ArenaRain />
              <div className="absolute inset-x-4 bottom-5 h-px bg-gradient-to-r from-transparent via-[#2e3449] to-transparent" />
              <div className="absolute inset-x-0 bottom-5 flex justify-center">
                <ArenaRobot
                  name={previewName}
                  look={look}
                  expression={saved ? 'happy' : 'idle'}
                  alive
                />
              </div>
            </div>

            {/* Name plate */}
            <div>
              <label
                htmlFor="arena-bot-name"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#717588] mb-1"
              >
                {t('arenaBotSettings.botName')}
              </label>
              <input
                id="arena-bot-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSaved(false);
                }}
                placeholder={t('arenaBotSettings.eGZorg7')}
                className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3 py-2 text-sm text-white font-['Space_Grotesk'] font-bold uppercase tracking-wider text-center outline-none transition"
                style={{
                  borderBottomColor: arenaBotColor(previewName, look),
                  borderBottomWidth: 2,
                }}
                maxLength={ARENA_BOT_NAME_MAX}
                required
              />
            </div>

            {/* Record */}
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#00f59b]">
                  {t('arenaBotSettings.record')}
                </span>
                <span className="flex-1 h-px bg-gradient-to-r from-[#00f59b]/50 to-transparent" />
              </div>
              <div className="flex gap-1.5">
                <RecordTile
                  value={String(record.wins)}
                  label={t('arenaBotSettings.wins')}
                  highlight
                />
                <RecordTile value={String(record.fights)} label={t('arenaBotSettings.fights')} />
              </div>
              {/* Win rate (will also drive unlock progress) */}
              <div
                className="relative mt-1.5 h-4 bg-[#1e2232] border border-[#262a39] overflow-hidden"
                aria-label={t('arenaBotSettings.wins2', { winRate })}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-[#00f59b]/80 shadow-[0_0_6px_#00f59b] transition-[width] duration-500"
                  style={{ width: `${winRate}%` }}
                />
                <span className="relative z-10 block text-center font-mono text-[9px] leading-[14px] font-bold uppercase tracking-wider text-white [text-shadow:0_1px_2px_#000,0_0_3px_#000]">
                  {t('arenaBotSettings.winRate', { rate: winRate })}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || !isDirty || !name.trim() || !skill || pointsLeft !== 0}
              className="w-full clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase px-5 py-2.5 transition-all neon-glow disabled:opacity-40 disabled:hover:bg-[#00f59b] disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('profileSettingsTab.saving')}</span>
                </>
              ) : (
                <span>{t('arenaBotSettings.saveTheBot')}</span>
              )}
            </button>

            {error && (
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/40 text-rose-300 text-[11px] font-mono flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {saved && (
              <div className="p-2.5 bg-[#00f59b]/10 border border-[#00f59b]/40 text-[#00f59b] text-[11px] font-mono flex items-start gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{t('arenaBotSettings.botSavedReadyForThe')}</span>
              </div>
            )}
          </div>

          {/* ── Settings ── */}
          <div className="flex-1 min-w-0 space-y-5">
            {/* Apparence */}
            <div>
              <span className={SECTION_TITLE}>{t('userSettingsModal.appearance')}</span>
              <div
                className="flex flex-wrap gap-1 mb-2"
                role="tablist"
                aria-label={t('arenaBotSettings.slots')}
              >
                {LOOK_TABS.map((tab) => {
                  const active = lookTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setLookTab(tab.id)}
                      className={`px-2.5 py-1.5 font-mono text-[11px] uppercase border transition cursor-pointer ${
                        active
                          ? 'bg-[#00f59b]/15 border-[#00f59b] text-[#00f59b] font-bold'
                          : 'bg-[#141622] border-[#262a39] text-[#85899c] hover:text-white hover:border-[#2e3449]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="p-3 bg-[#141622] border border-[#262a39]">
                {lookTab === 'color' ? (
                  <>
                    {/* 11 colors + the custom picker: 2 rows of 6 */}
                    <div className="grid grid-cols-6 gap-2">
                      {ARENA_LOOK_COLOR_IDS.map((id: ArenaLookColor) => {
                        const active = look.color === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              changeLook({ color: id });
                              setPickerOpen(false);
                            }}
                            aria-pressed={active}
                            aria-label={t('arenaBotSettings.color2', { id })}
                            className={`aspect-square border-2 transition cursor-pointer ${active ? 'border-white' : 'border-transparent hover:border-[#5c6074]'}`}
                            style={{
                              background: ARENA_LOOK_COLORS[id],
                              boxShadow: active ? `0 0 10px ${ARENA_LOOK_COLORS[id]}` : undefined,
                            }}
                          />
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setPickerOpen((o) => !o)}
                        aria-expanded={pickerOpen}
                        aria-label={t('arenaBotSettings.customColor')}
                        title={t('arenaBotSettings.customColor')}
                        className={`aspect-square border-2 border-transparent flex items-center justify-center transition cursor-pointer ${
                          customColor || pickerOpen
                            ? 'shadow-[0_0_10px_rgba(255,255,255,0.35)]'
                            : ''
                        }`}
                        style={{
                          // Rainbow edge in the border, same size as the other cells
                          background: `linear-gradient(${customColor ?? '#141622'}, ${customColor ?? '#141622'}) padding-box, conic-gradient(#ff4747, #ffc857, #c6ff00, #00f59b, #4dd0e1, #6aa8ff, #b388ff, #ff5c8a, #ff4747) border-box`,
                        }}
                      >
                        <Pipette
                          className="w-3.5 h-3.5"
                          style={{ color: customColor ? '#0b0d14' : '#fff' }}
                        />
                      </button>
                    </div>
                    {pickerOpen && (
                      <ArenaColorPicker
                        value={customColor ?? arenaBotColor(previewName, look)}
                        onChange={(hex) => changeLook({ color: hex as ArenaLook['color'] })}
                      />
                    )}
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(ARENA_LOOK_ITEMS[lookTab] as readonly ArenaLookItem[]).map((item) => {
                      const active = look[lookTab] === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={item.locked}
                          onClick={() => changeLook({ [lookTab]: item.id } as Partial<ArenaLook>)}
                          aria-pressed={active}
                          title={item.locked ? t('skinSettings.locked') : undefined}
                          className={`text-left px-2.5 py-2 border font-mono text-[11px] leading-tight transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-[#141622] disabled:hover:border-[#262a39] flex items-center gap-2 ${choiceClass(active)}`}
                        >
                          <span
                            className={`flex-1 min-w-0 ${active ? 'text-[#00f59b] font-bold' : 'text-white'}`}
                          >
                            {label('arenaItem', `${lookTab}:${item.id}`)}
                          </span>
                          {item.locked && (
                            <Lock
                              className="w-3.5 h-3.5 shrink-0 text-[#717588]"
                              aria-label={t('skinSettings.locked')}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Stats */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 mb-2">
                <span className="font-mono text-xs uppercase text-[#85899c]">
                  {t('arenaBotSettings.stats')}
                </span>
                <span
                  className={`font-mono text-[11px] uppercase whitespace-nowrap ${pointsLeft === 0 ? 'text-[#717588]' : 'text-[#00f59b]'}`}
                >
                  {t('arenaBotSettings.freePoints')} {pointsLeft} / {ARENA_FREE_POINTS}
                </span>
              </div>
              <div className="p-3 bg-[#141622] border border-[#262a39] space-y-3">
                {ARENA_STAT_KEYS.map((key) => (
                  <div key={key}>
                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="font-mono text-xs text-white">
                        {label('arenaStat', key)}
                      </span>
                      <span className="font-mono text-[10px] text-[#5c6074] truncate">
                        {STAT_HINTS[key]}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => changeStat(key, -1)}
                        disabled={stats[key] <= ARENA_BASE_STAT}
                        className={STEP_BTN}
                        aria-label={t('arenaBotSettings.removeAPointFrom', {
                          v1: label('arenaStat', key).toLowerCase(),
                        })}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex-1 flex gap-0.5 min-w-0" aria-hidden="true">
                        {Array.from({ length: ARENA_STAT_MAX }, (_, i) => (
                          <div
                            key={i}
                            className={`h-2.5 flex-1 ${
                              i < ARENA_BASE_STAT
                                ? 'bg-[#2e3449]'
                                : i < stats[key]
                                  ? 'bg-[#00f59b]'
                                  : 'bg-[#1e2232]'
                            }`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => changeStat(key, 1)}
                        disabled={stats[key] >= ARENA_STAT_MAX || pointsLeft <= 0}
                        className={STEP_BTN}
                        aria-label={t('arenaBotSettings.addAPointTo', {
                          v1: label('arenaStat', key).toLowerCase(),
                        })}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-5 text-right font-mono text-sm font-bold text-white">
                        {stats[key]}
                      </span>
                    </div>
                  </div>
                ))}
                <p className="font-mono text-[10px] text-[#717588] pt-1 border-t border-[#262a39]">
                  {maxHp} {t('arenaBotSettings.hpAbout')} {damage}{' '}
                  {t('arenaBotSettings.damagePerHit')}
                </p>
              </div>
            </div>

            {/* Special attack: one block per row, full width */}
            <div>
              <span className={SECTION_TITLE}>{t('arenaBotSettings.specialAttack')}</span>
              <div className="space-y-1.5">
                {ARENA_SKILL_IDS.map((id) => {
                  const active = skill === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setSkill(id);
                        setSaved(false);
                      }}
                      aria-pressed={active}
                      className={`w-full text-left px-3 py-2 border transition cursor-pointer ${choiceClass(active)}`}
                    >
                      <div
                        className={`font-mono text-xs font-bold ${active ? 'text-[#00f59b]' : 'text-white'}`}
                      >
                        {label('arenaSkillName', id)}
                      </div>
                      <div className="font-mono text-[11px] text-[#85899c] mt-0.5">
                        {label('arenaSkillDesc', id)}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="font-mono text-[11px] text-[#717588] mt-2">
                {t('arenaBotSettings.inEachFightYouWill')}
              </p>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
