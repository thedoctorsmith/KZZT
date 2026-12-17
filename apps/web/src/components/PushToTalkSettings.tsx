import { useEffect, useRef, useState } from 'react';
import { Keyboard } from 'lucide-react';
import type { VoiceProcessingSettings } from '../lib/audioSettings';
import {
  isDesktopApp,
  pttKeyFromEvent,
  pttKeyLabels,
  pttKeyProblem,
  setPttRecording,
} from '../lib/pushToTalk';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const KBD =
  'px-1.5 py-0.5 bg-[#171c28] border border-[#2f3b54] text-[#00f59b] rounded-xs font-mono text-[11px] font-bold';

const MODES: { id: VoiceProcessingSettings['inputMode']; title: string }[] = [
  {
    id: 'voice',
    get title() {
      return i18n.t('pushToTalkSettings.voiceActivity');
    },
  },
  {
    id: 'ptt',
    get title() {
      return i18n.t('pushToTalkSettings.pushToTalk');
    },
  },
];

interface Props {
  settings: VoiceProcessingSettings;
  onChange: <K extends keyof VoiceProcessingSettings>(
    key: K,
    value: VoiceProcessingSettings[K],
  ) => void;
}

/** Settings › Voice: input mode (voice detection or push-to-talk). */
export function PushToTalkSettings({ settings, onChange }: Props) {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Picking the key: the next combination pressed is saved (Escape cancels)
  useEffect(() => {
    if (!recording) return;
    setPttRecording(true);
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        setRecording(false);
        return;
      }
      const key = pttKeyFromEvent(e);
      if (!key) return;
      const problem = pttKeyProblem(key);
      setError(problem);
      if (!problem) onChangeRef.current('pttKey', key);
      setRecording(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      setPttRecording(false);
    };
  }, [recording]);

  return (
    <div className="space-y-3">
      <label className="block font-mono text-xs uppercase text-[#85899c] flex items-center gap-2">
        <Keyboard className="w-3.5 h-3.5 text-[#00f59b]" />
        <span>{t('pushToTalkSettings.inputMode')}</span>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {MODES.map((mode) => {
          const isSelected = settings.inputMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChange('inputMode', mode.id)}
              className={`p-3.5 text-left border transition-all duration-200 cursor-pointer clip-chamfer-xs ${
                isSelected
                  ? 'bg-[#151a24] border-[#00f59b] shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                  : 'bg-[#151724] border-[#262a39] hover:border-[#3e455e] hover:bg-[#1a1d2c]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-['Space_Grotesk'] text-xs font-bold text-white tracking-wide uppercase">
                  {mode.title}
                </span>
                {isSelected && (
                  <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 border bg-[#00f59b]/15 text-[#00f59b] border-[#00f59b]/35">
                    {t('settings.customization.active')}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {settings.inputMode === 'ptt' && (
        <div className="p-4 bg-[#141622] border border-[#262a39] space-y-4">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="font-['Space_Grotesk'] text-xs font-bold text-white uppercase mb-1.5">
                {t('pushToTalkSettings.key')}
              </div>
              <div className="flex items-center gap-1">
                {recording ? (
                  <span className="font-mono text-[11px] text-[#00f59b] animate-pulse">
                    {t('pushToTalkSettings.pressTheCombinationEscTo')}
                  </span>
                ) : (
                  pttKeyLabels(settings.pttKey).map((k) => (
                    <kbd key={k} className={KBD}>
                      {k}
                    </kbd>
                  ))
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setRecording((r) => !r);
              }}
              className="shrink-0 whitespace-nowrap px-3 py-1.5 bg-[#1a1d29] hover:bg-[#00f59b] hover:text-black border border-[#2c3144] hover:border-[#00f59b] text-[#00f59b] font-mono text-xs font-bold uppercase transition cursor-pointer clip-chamfer-xs"
            >
              {recording ? t('common.cancel') : t('pushToTalkSettings.chooseTheKey')}
            </button>
          </div>
          {error && <p className="font-mono text-[10px] text-rose-400 leading-relaxed">{error}</p>}

          <div>
            <div className="flex items-center justify-between font-mono text-xs text-[#85899c] mb-1">
              <span>{t('pushToTalkSettings.releaseDelay')}</span>
              <span className="text-[#00f59b]">{settings.pttReleaseDelay} ms</span>
            </div>
            <input
              type="range"
              min="0"
              max="1000"
              step="50"
              value={settings.pttReleaseDelay}
              onChange={(e) => onChange('pttReleaseDelay', Number(e.target.value))}
              aria-label={t('pushToTalkSettings.releaseDelay2')}
              className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer"
            />
            <p className="font-mono text-[10px] text-[#636677] mt-1">
              {t('pushToTalkSettings.theMicrophoneStaysOpenA')}
            </p>
          </div>

          <p className="font-mono text-[10px] text-[#636677] leading-relaxed">
            {isDesktopApp()
              ? t('pushToTalkSettings.alsoWorksWhenKzztIs')
              : t('pushToTalkSettings.inTheBrowserTheKey')}
          </p>
        </div>
      )}
    </div>
  );
}
