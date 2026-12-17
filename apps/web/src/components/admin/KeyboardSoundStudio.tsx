import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Copy,
  Keyboard,
  Loader2,
  Play,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
import { KEYBOARD_SYNTH_LIMITS, type KeyboardSoundProfile } from '@kzzt/shared';
import { fetchWithAuth } from '../../lib/api';
import {
  KEYBOARD_SOUND_OPTIONS,
  MECANIQUE_DOUX,
  isSoundKey,
  keyboardSound,
  matchLoudness,
  measureKeyboardSound,
  refreshCustomKeyboardSounds,
  useKeyboardSoundOptions,
  type KeyboardSoundMeasure,
  type KeyboardSynthParams,
} from '../../lib/keyboardSound';
import { useToast } from '../../context/ToastContext';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');
const PREVIEW_VOLUME = 0.6;

type NumericKey = keyof typeof KEYBOARD_SYNTH_LIMITS;
interface SliderDef {
  k: NumericKey;
  label: string;
  unit: string;
  step: number;
  help: string;
}
const GROUPS: { title: string; sliders: SliderDef[]; stabilizers?: boolean }[] = [
  {
    get title() {
      return i18n.t('keyboardSoundStudio.attack');
    },
    sliders: [
      {
        k: 'contact',
        get label() {
          return i18n.t('keyboardSoundStudio.contact');
        },
        unit: '%',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.theSmallClickAtThe');
        },
      },
      {
        k: 'brightness',
        get label() {
          return i18n.t('keyboardSoundStudio.brightness');
        },
        unit: 'Hz',
        step: 50,
        get help() {
          return i18n.t('keyboardSoundStudio.fromMuffledToCrisp');
        },
      },
    ],
  },
  {
    get title() {
      return i18n.t('keyboardSoundStudio.body');
    },
    sliders: [
      {
        k: 'pitch',
        get label() {
          return i18n.t('keyboardSoundStudio.pitch');
        },
        unit: 'Hz',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.lowThockHigher');
        },
      },
      {
        k: 'body',
        get label() {
          return i18n.t('keyboardSoundStudio.body');
        },
        unit: '%',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.strengthOfTheResonance');
        },
      },
      {
        k: 'resonance',
        get label() {
          return i18n.t('keyboardSoundStudio.resonance');
        },
        unit: 'ms',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.dryLongRinging');
        },
      },
    ],
  },
  {
    get title() {
      return i18n.t('keyboardSoundStudio.bottomOut');
    },
    sliders: [
      {
        k: 'thud',
        get label() {
          return i18n.t('keyboardSoundStudio.impact');
        },
        unit: '%',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.theDullSoundOfThe');
        },
      },
      {
        k: 'release',
        get label() {
          return i18n.t('keyboardSoundStudio.release');
        },
        unit: '%',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.soundOfTheKeyComing');
        },
      },
    ],
  },
  {
    get title() {
      return i18n.t('keyboardSoundStudio.overall');
    },
    sliders: [
      {
        k: 'softness',
        get label() {
          return i18n.t('keyboardSoundStudio.softness');
        },
        unit: '%',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.cutsTheHighsAntiClatter');
        },
      },
      {
        k: 'variation',
        get label() {
          return i18n.t('keyboardSoundStudio.variations');
        },
        unit: '%',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.n0AlwaysTheSameSound');
        },
      },
    ],
  },
  {
    get title() {
      return i18n.t('keyboardSoundStudio.spaceBar');
    },
    stabilizers: true,
    sliders: [
      {
        k: 'spacePitch',
        get label() {
          return i18n.t('keyboardSoundStudio.spaceBarPitch');
        },
        unit: '%',
        step: 1,
        get help() {
          return i18n.t('keyboardSoundStudio.comparedWithTheOtherKeys');
        },
      },
    ],
  },
];

const CARD = 'bg-[#141620] border border-[#262a39] p-5';
const LABEL = 'font-mono text-[10px] uppercase tracking-wider text-[#717588]';

/** Profile shown in the list: built-in (read-only) or created (editable). */
interface Entry {
  id: string; // server id for a created sound, "builtin:…" for a built-in one, "new" for a draft
  name: string;
  params: KeyboardSynthParams;
  builtin: boolean;
}

/**
 * The console's sound studio: create, listen to and name typing sounds offered to every
 * member. Platform owner only (also checked by the server).
 */
export function KeyboardSoundStudio() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const options = useKeyboardSoundOptions();
  const [unsaved, setUnsaved] = useState<Entry | null>(null);
  const entries: Entry[] = useMemo(() => {
    const builtin = KEYBOARD_SOUND_OPTIONS.filter((o) => o.kind === 'synth' && o.params).map(
      (o) => ({
        id: `builtin:${o.id}`,
        name: o.name,
        params: o.params!,
        builtin: true,
      }),
    );
    const custom = options
      .filter((o) => o.id.startsWith('custom:') && o.params)
      .map((o) => ({
        id: o.id.slice('custom:'.length),
        name: o.name,
        params: o.params!,
        builtin: false,
      }));
    return [...builtin, ...custom, ...(unsaved ? [unsaved] : [])];
  }, [options, unsaved]);

  const [selectedId, setSelectedId] = useState('builtin:doux');
  const selected = entries.find((e) => e.id === selectedId) ?? entries[0]!;
  const [draft, setDraft] = useState<KeyboardSynthParams>(selected.params);
  const [name, setName] = useState(selected.name);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [measure, setMeasure] = useState<KeyboardSoundMeasure | null>(null);
  const [level, setLevel] = useState(1);
  const [typed, setTyped] = useState('');
  const [demoRunning, setDemoRunning] = useState(false);
  const padRef = useRef<HTMLTextAreaElement>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void refreshCustomKeyboardSounds();
  }, []);

  const select = (e: Entry) => {
    setSelectedId(e.id);
    setDraft({ ...e.params });
    setName(e.name);
    setConfirmDelete(false);
  };

  // Measurements and matched level, recomputed after each setting
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const [m, l] = await Promise.all([
        measureKeyboardSound({ ...draft, variation: 0 }),
        matchLoudness(draft),
      ]);
      if (!cancelled) {
        setMeasure(m);
        setLevel(l);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft]);

  const play = (key: string, phase: 'down' | 'up') =>
    keyboardSound.playParams(draft, PREVIEW_VOLUME * level, phase, key);
  const preview = () => {
    play('k', 'down');
    setTimeout(() => play('k', 'up'), 95);
  };

  const changed =
    !selected.builtin &&
    (JSON.stringify(draft) !== JSON.stringify(selected.params) || name.trim() !== selected.name);
  const readOnly = selected.builtin;

  const setParam = (k: keyof KeyboardSynthParams, v: number | boolean) => {
    if (readOnly) return;
    setDraft((d) => ({ ...d, [k]: v }));
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(preview, 160);
  };

  const duplicate = (from: Entry, label: string) => {
    const entry: Entry = {
      id: 'new',
      name: label.slice(0, 32),
      params: { ...draft },
      builtin: false,
    };
    if (from.id !== selected.id) entry.params = { ...from.params };
    setUnsaved(entry);
    setSelectedId('new');
    setDraft({ ...entry.params });
    setName(entry.name);
    toast.info(t('keyboardSoundStudio.copyCreatedGiveItA'));
  };

  const save = async () => {
    if (readOnly || saving) return;
    const clean = name.trim();
    if (clean.length < 2) {
      toast.error(t('keyboardSoundStudio.theNameMustBeAt'));
      return;
    }
    setSaving(true);
    try {
      const isNew = selected.id === 'new';
      const res = await fetchWithAuth(
        `${API_BASE_URL}/api/admin/keyboard-sounds${isNew ? '' : `/${selected.id}`}`,
        {
          method: isNew ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: clean, params: draft }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('skinSettings.couldNotSave'));
      const saved = data as KeyboardSoundProfile;
      setUnsaved(null);
      await refreshCustomKeyboardSounds();
      setSelectedId(saved.id);
      setName(saved.name);
      toast.success(
        t('keyboardSoundStudio.isAvailableToAllMembers', { name: saved.name }),
        t('keyboardSoundStudio.workshopSaved'),
      );
    } catch (err: any) {
      toast.error(err.message || t('skinSettings.couldNotSave'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (readOnly) return;
    if (selected.id === 'new') {
      setUnsaved(null);
      select(entries[0]!);
      return;
    }
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/keyboard-sounds/${selected.id}`, {
        method: 'DELETE',
      });
      if (!res.ok)
        throw new Error(
          (await res.json().catch(() => ({}))).error || t('keyboardSoundStudio.couldNotDelete'),
        );
      await refreshCustomKeyboardSounds();
      select(entries[0]!);
      toast.success(t('keyboardSoundStudio.soundDeletedThoseWhoUsed'));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const onPadKey = (e: KeyboardEvent<HTMLTextAreaElement>, phase: 'down' | 'up') => {
    if (phase === 'down' && e.repeat) return;
    if (isSoundKey(e)) play(e.key, phase);
  };

  const runDemo = async () => {
    if (demoRunning) return;
    setDemoRunning(true);
    let text = '';
    setTyped('');
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const press = async (key: string, change: 'add' | 'back' | 'none') => {
      play(key, 'down');
      if (change === 'add') text += key;
      if (change === 'back') text = text.slice(0, -1);
      setTyped(text);
      await wait(55 + Math.random() * 45);
      play(key, 'up');
    };
    const DEMO_PHRASE = i18n.t('keyboardSoundStudio.demoPhrase');
    for (let i = 0; i < DEMO_PHRASE.length; i++) {
      if (i === 12) {
        await press('x', 'add');
        await wait(160);
        await press('Backspace', 'back');
        await wait(110);
      }
      const ch = DEMO_PHRASE[i]!;
      await press(ch, 'add');
      await wait((ch === ' ' ? 120 : 70) + Math.random() * 90);
    }
    await wait(150);
    await press('Enter', 'none');
    setDemoRunning(false);
  };

  const highClass = !measure
    ? ''
    : measure.highPct > 15
      ? 'text-rose-400'
      : measure.highPct > 8
        ? 'text-amber-400'
        : 'text-[#00f59b]';
  const peakAfterLevel = measure ? measure.peak * level : 0;

  return (
    <div className="max-w-6xl mx-auto grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] items-start">
      {/* Profils */}
      <section className={`${CARD} space-y-4`} aria-label={t('keyboardSoundStudio.typingProfiles')}>
        <div className="flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-[#00f59b]" />
          <h3 className="font-['Space_Grotesk'] text-sm font-bold uppercase tracking-wider text-white">
            {t('keyboardSoundStudio.typingProfiles')}
          </h3>
        </div>
        <p className="text-xs text-[#848796] font-mono leading-relaxed">
          {t('keyboardSoundStudio.savedSoundsShowUpIn')}
        </p>
        <div className="space-y-2">
          {entries.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => select(e)}
              aria-current={e.id === selected.id}
              className={`w-full text-left p-3 border transition cursor-pointer ${
                e.id === selected.id
                  ? 'border-[#00f59b]/60 bg-[#00f59b]/10 shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.08)]'
                  : 'border-[#2c3144] bg-[#1a1d29] hover:border-[#00f59b]/50'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-['Space_Grotesk'] text-[13px] font-bold uppercase text-white truncate">
                  {e.name}
                </span>
                {e.id === 'builtin:doux' && (
                  <span className="font-mono text-[9px] uppercase px-1.5 py-px border border-[#00f59b]/35 bg-[#00f59b]/10 text-[#00f59b] shrink-0">
                    {t('keyboardSoundStudio.default')}
                  </span>
                )}
                {e.id === 'new' && (
                  <span className="font-mono text-[9px] uppercase px-1.5 py-px border border-amber-400/40 bg-amber-400/10 text-amber-400 shrink-0">
                    {t('keyboardSoundStudio.notSaved')}
                  </span>
                )}
              </span>
              <span className="block font-mono text-[10px] text-[#717588] mt-0.5">
                {e.builtin
                  ? t('keyboardSoundStudio.builtIntoKzzt')
                  : e.id === 'new'
                    ? t('keyboardSoundStudio.draft')
                    : t('keyboardSoundStudio.madeInTheWorkshop')}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            duplicate(
              {
                id: 'builtin:doux',
                name: t('keyboardSoundStudio.softMechanical'),
                params: MECANIQUE_DOUX,
                builtin: true,
              },
              t('keyboardSoundStudio.newSound'),
            )
          }
          className="btn-cyber-interactive w-full flex items-center justify-center gap-2 px-4 py-2 border text-xs font-mono cursor-pointer bg-[#00f59b]/10 hover:bg-[#00f59b]/25 border-[#00f59b]/30 text-[#00f59b]"
        >
          <Plus className="w-4 h-4" /> {t('keyboardSoundStudio.newSound2')}
        </button>
      </section>

      {/* Editor */}
      <section
        className={`${CARD} space-y-5 min-w-0`}
        aria-label={t('keyboardSoundStudio.soundEditor')}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <SlidersHorizontal className="w-4 h-4 text-[#00f59b]" />
          <h3 className="font-['Space_Grotesk'] text-sm font-bold uppercase tracking-wider text-white">
            {t('keyboardSoundStudio.editor')}
          </h3>
          {readOnly && (
            <span className="font-mono text-[9px] uppercase px-1.5 py-px border border-[#00f59b]/35 bg-[#00f59b]/10 text-[#00f59b]">
              {t('keyboardSoundStudio.builtInDuplicateItTo')}
            </span>
          )}
        </div>

        <div className="flex items-end gap-3">
          <label className="flex-1 min-w-0 space-y-1.5">
            <span className={LABEL}>{t('keyboardSoundStudio.soundName')}</span>
            <input
              type="text"
              value={name}
              maxLength={32}
              disabled={readOnly}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3 py-2 text-sm text-white font-mono outline-none disabled:opacity-60"
            />
          </label>
          <span className="font-mono text-[10px] text-[#717588] pb-2.5 tabular-nums">
            {name.length} / 32
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {GROUPS.map((g) => (
            <fieldset
              key={g.title}
              className="border border-[#262a39] px-3.5 pb-3.5 pt-2 space-y-3 min-w-0"
            >
              <legend className="px-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#00f59b]">
                {g.title}
              </legend>
              {g.sliders.map((sd) => {
                const [min, max] = KEYBOARD_SYNTH_LIMITS[sd.k];
                return (
                  <label key={sd.k} className="block space-y-1">
                    <span className="flex justify-between font-mono text-[11px] uppercase">
                      <span className="text-[#d6d8e2]">{sd.label}</span>
                      <span className="text-[#00f59b] tabular-nums">
                        {draft[sd.k]} {sd.unit}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={sd.step}
                      value={draft[sd.k]}
                      disabled={readOnly}
                      onChange={(e) => setParam(sd.k, Number(e.target.value))}
                      className="w-full accent-[#00f59b] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                    />
                    <span className="block font-mono text-[9px] text-[#717588]">{sd.help}</span>
                  </label>
                );
              })}
              {g.stabilizers && (
                <button
                  type="button"
                  onClick={() => setParam('stabilizers', !draft.stabilizers)}
                  disabled={readOnly}
                  aria-pressed={draft.stabilizers}
                  className="w-full flex items-center justify-between gap-3 font-mono text-[11px] uppercase text-[#d6d8e2] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="text-left">
                    {t('keyboardSoundStudio.stabilizers')}
                    <span className="block normal-case text-[9px] text-[#717588]">
                      {t('keyboardSoundStudio.lightRattleAfterTheSpace')}
                    </span>
                  </span>
                  <span
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${draft.stabilizers ? 'bg-[#00f59b]' : 'bg-[#2b3145]'}`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-black absolute top-1 transition-transform ${draft.stabilizers ? 'left-6' : 'left-1'}`}
                    />
                  </span>
                </button>
              )}
            </fieldset>
          ))}
        </div>

        {/* Listening and measurements */}
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_230px]">
          <div className="space-y-2 min-w-0">
            <label htmlFor="studio-pad" className={LABEL}>
              {t('keyboardSoundStudio.listen')}
            </label>
            <textarea
              id="studio-pad"
              ref={padRef}
              data-keyboard-sound="self"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => onPadKey(e, 'down')}
              onKeyUp={(e) => onPadKey(e, 'up')}
              placeholder={t('keyboardSoundStudio.typeHereToHearThe')}
              spellCheck={false}
              className="w-full min-h-[86px] resize-y bg-[#1b1e2a] border border-[#2e3449] focus:border-[#00f59b] focus:shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.15)] px-3 py-2.5 text-sm text-white font-mono outline-none"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={runDemo}
                disabled={demoRunning}
                className="btn-cyber-interactive flex items-center gap-2 px-3 py-1.5 border text-xs font-mono cursor-pointer bg-[#00f59b]/10 hover:bg-[#00f59b]/25 border-[#00f59b]/30 text-[#00f59b] disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" /> {t('keyboardSoundStudio.playTheDemo')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTyped('');
                  padRef.current?.focus();
                }}
                className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white px-1 cursor-pointer"
              >
                {t('keyboardSoundStudio.clear')}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <span className={LABEL}>{t('keyboardSoundStudio.measurements')}</span>
            <div className="flex justify-between items-baseline border-b border-[#262a39] pb-1.5">
              <span className={LABEL}>{t('keyboardSoundStudio.latency')}</span>
              <b className="font-mono text-sm font-medium tabular-nums text-[#00f59b]">
                {measure ? t('keyboardSoundStudio.ms', { v1: measure.delayMs.toFixed(1) }) : '…'}
              </b>
            </div>
            <div className="flex justify-between items-baseline border-b border-[#262a39] pb-1.5">
              <span className={LABEL}>{t('keyboardSoundStudio.highs4Khz')}</span>
              <b className={`font-mono text-sm font-medium tabular-nums ${highClass}`}>
                {measure ? `${measure.highPct.toFixed(1)} %` : '…'}
              </b>
            </div>
            <div className="flex justify-between items-baseline border-b border-[#262a39] pb-1.5">
              <span className={LABEL}>{t('keyboardSoundStudio.normalizedLevel')}</span>
              <b className="font-mono text-sm font-medium tabular-nums text-[#d6d8e2]">
                ×{level.toFixed(2)}
              </b>
            </div>
            <div className="flex justify-between items-baseline border-b border-[#262a39] pb-1.5">
              <span className={LABEL}>{t('keyboardSoundStudio.peak')}</span>
              <b
                className={`font-mono text-sm font-medium tabular-nums ${peakAfterLevel > 0.95 ? 'text-amber-400' : 'text-[#00f59b]'}`}
              >
                {measure
                  ? peakAfterLevel > 0.95
                    ? t('keyboardSoundStudio.limited', { v1: peakAfterLevel.toFixed(2) })
                    : peakAfterLevel.toFixed(2)
                  : '…'}
              </b>
            </div>
            <Waveform wave={measure?.wave ?? []} />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#262a39] pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={save}
              disabled={readOnly || saving || (!changed && selected.id !== 'new')}
              className="clip-chamfer-sm inline-flex items-center gap-2 h-10 px-4 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition neon-glow cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}{' '}
              {t('skinSettings.save')}
            </button>
            <button
              type="button"
              onClick={() => duplicate(selected, `${name.trim() || selected.name} (copie)`)}
              className="btn-cyber-interactive flex items-center gap-2 px-3 py-2 border text-xs font-mono cursor-pointer bg-[#00f59b]/10 hover:bg-[#00f59b]/25 border-[#00f59b]/30 text-[#00f59b]"
            >
              <Copy className="w-3.5 h-3.5" /> {t('keyboardSoundStudio.duplicate')}
            </button>
            {changed && (
              <button
                type="button"
                onClick={() => select(selected)}
                className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white px-1 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" /> {t('keyboardSoundStudio.undoTheChanges')}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={remove}
            disabled={readOnly}
            className={`btn-cyber-interactive flex items-center gap-2 px-3 py-2 border text-xs font-mono cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
              confirmDelete
                ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                : 'bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/40 text-rose-400'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />{' '}
            {selected.id === 'new'
              ? t('keyboardSoundStudio.cancel')
              : confirmDelete
                ? t('adminDashboard.confirmTheDeletion')
                : t('deleteAccount.word')}
          </button>
        </div>
      </section>
    </div>
  );
}

/** Waveform of a keystroke (first 200 ms). */
function Waveform({ wave }: { wave: number[] }) {
  const { t } = useTranslation();
  const max = Math.max(0.0001, ...wave);
  const path = wave
    .map((v, i) => {
      const x = (i / Math.max(1, wave.length - 1)) * 240;
      const h = (v / max) * 28;
      return `M${x.toFixed(1)} ${(32 - h).toFixed(1)}V${(32 + h).toFixed(1)}`;
    })
    .join('');
  return (
    <svg
      viewBox="0 0 240 64"
      className="w-full h-16 bg-[#0d0f16] border border-[#262a39]"
      role="img"
      aria-label={t('keyboardSoundStudio.waveformOfAKeystroke')}
    >
      <line x1="0" x2="240" y1="32" y2="32" stroke="#262a39" strokeWidth="1" />
      <path d={path} stroke="#00f59b" strokeWidth="1" fill="none" />
    </svg>
  );
}
