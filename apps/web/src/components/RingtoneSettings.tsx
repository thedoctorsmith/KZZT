import { useEffect } from 'react';
import { BellRing, Play } from 'lucide-react';
import type { VoiceProcessingSettings } from '../lib/audioSettings';
import { RINGTONES } from '../lib/ringtones';
import { soundEffects } from '../lib/soundEffects';
import { useTranslation } from 'react-i18next';

interface Props {
  settings: VoiceProcessingSettings;
  onChange: <K extends keyof VoiceProcessingSettings>(
    key: K,
    value: VoiceProcessingSettings[K],
  ) => void;
}

/** Settings › Voice: ringtone for incoming private calls (choice with preview, volume). */
export function RingtoneSettings({ settings, onChange }: Props) {
  const { t } = useTranslation();
  // Settings closing: the current preview stops
  useEffect(() => () => soundEffects.stopRingPreview(), []);

  const silent = settings.ringtone === 'silent';

  return (
    <div className="space-y-3">
      <label className="block font-mono text-xs uppercase text-[#85899c] flex items-center gap-2">
        <BellRing className="w-3.5 h-3.5 text-[#00f59b]" />
        <span>{t('ringtoneSettings.privateCallRingtone')}</span>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {RINGTONES.map((ringtone) => {
          const isSelected = settings.ringtone === ringtone.id;
          return (
            <button
              key={ringtone.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                onChange('ringtone', ringtone.id);
                soundEffects.previewRingtone(ringtone.id, settings.ringtoneVolume);
              }}
              className={`p-3.5 text-left border transition-all duration-200 cursor-pointer clip-chamfer-xs ${
                isSelected
                  ? 'bg-[#151a24] border-[#00f59b] shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                  : 'bg-[#151724] border-[#262a39] hover:border-[#3e455e] hover:bg-[#1a1d2c]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="font-['Space_Grotesk'] text-xs font-bold text-white tracking-wide uppercase flex items-center gap-1.5">
                  {ringtone.periodMs > 0 && (
                    <Play
                      className={`w-3 h-3 ${isSelected ? 'text-[#00f59b]' : 'text-[#717588]'}`}
                    />
                  )}
                  {ringtone.label}
                </span>
                {isSelected && (
                  <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 border bg-[#00f59b]/15 text-[#00f59b] border-[#00f59b]/35">
                    {t('ringtoneSettings.active')}
                  </span>
                )}
              </div>
              <p className="font-mono text-[10px] text-[#787c91] leading-relaxed">
                {ringtone.description}
              </p>
            </button>
          );
        })}
      </div>

      {!silent && (
        <div>
          <div className="flex items-center justify-between font-mono text-xs text-[#85899c] mb-1">
            <span>{t('ringtoneSettings.ringtoneVolume')}</span>
            <span className="text-[#00f59b]">{settings.ringtoneVolume}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={settings.ringtoneVolume}
            onChange={(e) => onChange('ringtoneVolume', Number(e.target.value))}
            // Preview on slider release, at the new volume
            onPointerUp={(e) =>
              soundEffects.previewRingtone(settings.ringtone, Number(e.currentTarget.value))
            }
            onKeyUp={(e) =>
              soundEffects.previewRingtone(settings.ringtone, Number(e.currentTarget.value))
            }
            aria-label={t('ringtoneSettings.ringtoneVolume2')}
            className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer"
          />
        </div>
      )}
    </div>
  );
}
