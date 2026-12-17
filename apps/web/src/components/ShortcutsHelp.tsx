import { useEffect, useState } from 'react';
import { SHORTCUTS, comboLabels, type ShortcutDef } from '../lib/shortcuts';
import { getVoiceSettings } from '../lib/audioSettings';
import { pttKeyLabels } from '../lib/pushToTalk';
import { HelpGuide } from './HelpGuide';
import { FeedbackForm } from './FeedbackForm';
import { useTranslation } from 'react-i18next';

export type HelpTab = 'help' | 'shortcuts' | 'feedback';

const KBD =
  'px-1.5 py-0.5 bg-[#171c28] border border-[#2f3b54] text-[#00f59b] rounded-xs font-mono text-[11px] font-bold';
const GROUPS: ShortcutDef['group'][] = ['Navigation', 'Vocal', 'Général', 'Mode furtif'];
const GROUP_KEYS = {
  Navigation: 'shortcuts.groups.navigation',
  Vocal: 'shortcuts.groups.voice',
  Général: 'shortcuts.groups.general',
  'Mode furtif': 'shortcuts.groups.stealth',
} as const satisfies Record<ShortcutDef['group'], string>;

/** Push-to-talk: key chosen in Settings › Voice, shown even if the mode is off. */
function PushToTalkRow() {
  const { t } = useTranslation();
  const { inputMode, pttKey } = getVoiceSettings();
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="font-mono text-xs text-[#c4c7d4] min-w-0">
        {t('shortcutsHelp.pushToTalkHoldThe')}
        {inputMode !== 'ptt' && (
          <span className="block text-[10px] text-[#5c6074]">
            {t('shortcutsHelp.turnItOnInSettings')}
          </span>
        )}
      </span>
      <span className="flex items-center gap-1 shrink-0">
        {pttKeyLabels(pttKey).map((k) => (
          <kbd key={k} className={KBD}>
            {k}
          </kbd>
        ))}
      </span>
    </div>
  );
}

/** Shortcuts by group (help window and the Shortcuts tab in the settings). */
export function ShortcutList() {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      {GROUPS.map((group) => (
        <div key={group}>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#00f59b]">
              // {t(GROUP_KEYS[group])}
            </span>
            <span className="flex-1 h-px bg-gradient-to-r from-[#00f59b]/40 to-transparent" />
          </div>
          <div className="divide-y divide-[#262a39] border-y border-[#262a39]">
            {SHORTCUTS.filter((s) => s.group === group).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-2">
                <span className="font-mono text-xs text-[#c4c7d4] min-w-0">{s.label}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {s.combos.map((c, i) => (
                    <span key={i} className="flex items-center gap-1">
                      {i > 0 && (
                        <span className="font-mono text-[10px] text-[#5c6074] mx-0.5">
                          {t('shortcutsHelp.or')}
                        </span>
                      )}
                      {comboLabels(c).map((k) => (
                        <kbd key={k} className={KBD}>
                          {k}
                        </kbd>
                      ))}
                    </span>
                  ))}
                </span>
              </div>
            ))}
            {group === 'Vocal' && <PushToTalkRow />}
          </div>
        </div>
      ))}
    </div>
  );
}

const tabClass = (selected: boolean) =>
  `flex-1 -mb-px border-b-2 px-1 pt-2 pb-2.5 min-h-[40px] font-mono text-[10px] uppercase flex items-center justify-center cursor-pointer transition ${
    selected
      ? 'text-white border-[#00f59b]'
      : 'text-[#717588] border-transparent hover:text-[#d3d5de]'
  }`;

/** "Aide" window: platform guide, keyboard shortcuts, feedback (bug, idea) and link to the FAQ. */
export function ShortcutsHelpModal({
  onClose,
  initialTab = 'help',
  screen,
  onRepliesSeen,
}: {
  onClose: () => void;
  initialTab?: HelpTab;
  /** Team replies shown: the help button's dot goes off */
  onRepliesSeen: () => void;
  /** Screen shown on open, attached to feedback */
  screen: string;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<HelpTab>(initialTab);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-labelledby="shortcuts-help-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl max-h-[calc(100dvh-2rem)] flex flex-col bg-[#111622] border border-[#00f59b]/50 shadow-[0_0_40px_rgba(var(--theme-color-rgb,0,245,155),0.2)] clip-chamfer animate-modal-content"
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
        {/* Only the content scrolls: the frame, its cut corner and the top row stay in place */}
        <div className="overflow-y-auto [scrollbar-gutter:stable] p-6">
          <h2
            id="shortcuts-help-title"
            className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase"
          >
            {t('shortcuts.helpAndKeyboardShortcuts')}
          </h2>
          <div role="tablist" className="flex items-stretch border-b border-[#262a39] mb-5">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'help'}
              onClick={() => setTab('help')}
              className={tabClass(tab === 'help')}
            >
              {t('shortcutsHelp.guide')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'shortcuts'}
              onClick={() => setTab('shortcuts')}
              className={`${tabClass(tab === 'shortcuts')} max-md:hidden`}
            >
              {t('shortcutsHelp.keyboardShortcuts')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'feedback'}
              onClick={() => setTab('feedback')}
              className={tabClass(tab === 'feedback')}
            >
              {t('shortcutsHelp.reportAProblem')}
            </button>
          </div>

          {tab === 'help' ? (
            <HelpGuide onShowShortcuts={() => setTab('shortcuts')} />
          ) : tab === 'feedback' ? (
            <FeedbackForm screen={screen} onRepliesSeen={onRepliesSeen} />
          ) : (
            <div>
              <p className="font-mono text-xs text-[#717588] mb-5">
                {t('shortcutsHelp.saveTimeEverythingImportantWorks')}
              </p>
              <ShortcutList />
            </div>
          )}

          <div className="mt-5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition cursor-pointer"
            >
              {t('shortcutsHelp.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
