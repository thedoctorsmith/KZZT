import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';

import {
  getKeyboardSoundSettings,
  isSoundKey,
  keyboardSound,
  refreshCustomKeyboardSounds,
  saveKeyboardSoundSettings,
  useKeyboardSoundOptions,
} from '../../lib/keyboardSound';
import type { KeyboardSoundSettings } from '../../lib/keyboardSound';
import { soundEffects } from '../../lib/soundEffects';
import { useAppTheme } from '../../lib/theme';
import { Keyboard, Languages, Palette, Play, Sliders, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LOCALES, setLocale, type Locale } from '../../i18n';
import { CyberSelect } from '../CyberSelect';
/** State of the « Personnalisation » tab, kept by the settings window so it survives a tab switch. */
export function useCustomizationSettings(isOpen: boolean) {
  // Typing sounds: built-in + created in the studio (list re-read on open)
  const keyboardSoundOptions = useKeyboardSoundOptions();
  useEffect(() => {
    if (isOpen) void refreshCustomKeyboardSounds();
  }, [isOpen]);

  // Theme palette
  const { currentTheme, setTheme, themes } = useAppTheme();

  // Customization settings & keyboard sound feedback
  const [keyboardSettings, setKeyboardSettings] = useState<KeyboardSoundSettings>(() =>
    getKeyboardSoundSettings(),
  );

  useEffect(() => {
    const handleKeyboardSettingsChanged = (e: any) => {
      if (e.detail) {
        setKeyboardSettings(e.detail);
      }
    };
    window.addEventListener(
      'kzzt:keyboard_sound_settings_changed',
      handleKeyboardSettingsChanged as any,
    );
    return () => {
      window.removeEventListener(
        'kzzt:keyboard_sound_settings_changed',
        handleKeyboardSettingsChanged as any,
      );
    };
  }, []);

  const updateKeyboardSetting = <K extends keyof KeyboardSoundSettings>(
    key: K,
    value: KeyboardSoundSettings[K],
  ) => {
    const updated = saveKeyboardSoundSettings({ [key]: value });
    setKeyboardSettings(updated);
  };

  return {
    currentTheme,
    setTheme,
    themes,
    keyboardSettings,
    setKeyboardSettings,
    keyboardSoundOptions,
    updateKeyboardSetting,
  };
}

/** Settings > Personnalisation. */
export function CustomizationSettingsTab({
  customization,
}: {
  customization: ReturnType<typeof useCustomizationSettings>;
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const {
    currentTheme,
    setTheme,
    themes,
    keyboardSettings,
    keyboardSoundOptions,
    updateKeyboardSetting,
  } = customization;
  if (!user) return null;

  return (
    <>
      <div className="max-w-xl space-y-6 animate-in fade-in duration-200">
        <div>
          <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
            {t('settings.customization.title')}
          </h2>
        </div>

        <div>
          <label className="block font-mono text-xs uppercase text-[#85899c] mb-1.5 flex items-center gap-2">
            <Languages className="w-3.5 h-3.5 text-[#00f59b]" />
            <span>{t('settings.customization.language')}</span>
          </label>
          <CyberSelect
            ariaLabel={t('settings.customization.language')}
            value={i18n.resolvedLanguage ?? 'en'}
            onChange={(v) => setLocale(v as Locale)}
            options={LOCALES}
          />
        </div>

        {/* SECTION: THEME PALETTE */}
        <div className="space-y-4">
          <div className="flex items-center font-mono text-xs text-[#85899c]">
            <span className="flex items-center gap-1.5 uppercase tracking-wider">
              <Palette className="w-3.5 h-3.5 text-[#00f59b]" />
              <span>{t('settings.customization.themePalette')}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {themes.map((theme) => {
              const isSelected = currentTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    setTheme(theme.id);
                    soundEffects.playAction();
                  }}
                  className={`p-3.5 text-left border transition-all duration-200 relative group cursor-pointer clip-chamfer-xs ${
                    isSelected
                      ? 'bg-[#151a24] border-[var(--theme-color,#00f59b)] shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                      : 'bg-[#151724] border-[#262a39] hover:border-[#3e455e] hover:bg-[#1a1d2c]'
                  }`}
                >
                  {/* Header: color dot + theme name + ACTIF badge */}
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-4 h-4 rounded-full border border-black/40 shadow-sm shrink-0"
                        style={{
                          background: theme.previewBg,
                          boxShadow: isSelected ? `0 0 10px ${theme.primaryColor}` : undefined,
                        }}
                      />
                      <span className="font-['Space_Grotesk'] text-xs font-bold text-white tracking-wide uppercase">
                        {theme.name}
                      </span>
                    </div>
                    {isSelected && (
                      <span
                        className="font-mono text-[9px] font-bold px-1.5 py-0.5 border"
                        style={{
                          backgroundColor: `rgba(${theme.rgb}, 0.15)`,
                          color: theme.primaryColor,
                          borderColor: `rgba(${theme.rgb}, 0.35)`,
                        }}
                      >
                        {t('settings.customization.active')}
                      </span>
                    )}
                  </div>

                  {/* Theme description */}
                  <p className="font-mono text-[10px] text-[#787c91] leading-relaxed mb-3">
                    {theme.tagline}
                  </p>

                  {/* Gradient preview bar + hex code */}
                  <div className="flex items-center justify-between pt-2 border-t border-[#232738]">
                    <div className="flex items-center gap-1.5">
                      <div
                        className="w-16 h-2 rounded-sm"
                        style={{ background: theme.previewBg }}
                      />
                      <div
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: theme.primaryColor }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-[#5d6175] tracking-widest font-bold">
                      {theme.primaryColor.toUpperCase()}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* DIVIDER */}
        <div className="border-t border-[#232738] my-6" />

        {/* CARD: KEYBOARD TYPING SOUND */}
        <div className="space-y-4">
          <div
            className={`p-4 border transition-all duration-200 relative overflow-hidden ${
              keyboardSettings.enabled
                ? 'bg-[#141b24] border-[#00f59b]/50 shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.12)]'
                : 'bg-[#141622] border-[#262a39]'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Keyboard
                    className={`w-4 h-4 ${
                      keyboardSettings.enabled ? 'text-[#00f59b] animate-pulse' : 'text-[#717588]'
                    }`}
                  />
                  <span className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase tracking-wider">
                    {t('settings.customization.keyboardSound')}
                  </span>
                </div>
                <p className="font-mono text-xs text-[#8c90a4] leading-relaxed max-w-md">
                  {t('settings.customization.keyboardSoundHint')}
                </p>
              </div>

              <button
                type="button"
                onClick={() => updateKeyboardSetting('enabled', !keyboardSettings.enabled)}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                  keyboardSettings.enabled ? 'bg-[#00f59b]' : 'bg-[#2b3145]'
                }`}
                title={
                  keyboardSettings.enabled
                    ? t('settings.customization.keyboardSoundDisable')
                    : t('settings.customization.keyboardSoundEnable')
                }
              >
                <div
                  className={`w-4 h-4 rounded-full bg-black absolute top-1 transition-transform ${
                    keyboardSettings.enabled ? 'left-6' : 'left-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* KEYBOARD SOUND PICKER */}
          <div className="space-y-2">
            <div className="flex items-center justify-between font-mono text-xs text-[#85899c]">
              <span className="flex items-center gap-1.5 uppercase">
                <Sliders className="w-3.5 h-3.5 text-[#00f59b]" />
                <span>{t('settings.customization.keyboardProfile')}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {keyboardSoundOptions.map((sound) => {
                const isSelected = keyboardSettings.soundId === sound.id;
                return (
                  <div
                    key={sound.id}
                    onClick={() => {
                      updateKeyboardSetting('soundId', sound.id);
                      keyboardSound.preview(sound.id, keyboardSettings.volume || 60);
                    }}
                    className={`p-3 border transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#00f59b]/10 border-[#00f59b] text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.15)]'
                        : 'bg-[#181a26] border-[#262a39] hover:border-[#3d445c] text-[#a1a4b6]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                          isSelected ? 'border-[#00f59b]' : 'border-[#41465e]'
                        }`}
                      >
                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-[#00f59b]" />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-['Space_Grotesk'] text-xs font-bold text-white uppercase">
                            {sound.name}
                          </span>
                          {sound.badge && (
                            <span className="font-mono text-[9px] bg-[#00f59b]/20 text-[#00f59b] px-1 py-0.2 border border-[#00f59b]/30">
                              {sound.badge}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10px] text-[#6b7086]">{sound.description}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        keyboardSound.preview(sound.id, keyboardSettings.volume || 60);
                      }}
                      className="px-2.5 py-1 bg-[#1f2334] border border-[#2c3144] hover:border-[#00f59b] text-white font-mono text-[10px] flex items-center gap-1.5 transition cursor-pointer"
                      title={t('settings.customization.preview')}
                    >
                      <Play className="w-2.5 h-2.5 text-[#00f59b]" />
                      <span>{t('settings.customization.test')}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* KEYBOARD VOLUME BAR */}
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between font-mono text-xs text-[#85899c] mb-1">
              <span className="flex items-center gap-1.5 uppercase">
                <Volume2 className="w-3.5 h-3.5 text-[#00f59b]" />
                <span>{t('settings.customization.keyboardVolume')}</span>
              </span>
              <span className="text-[#00f59b] font-bold">{keyboardSettings.volume}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              disabled={!keyboardSettings.enabled}
              value={keyboardSettings.volume}
              onChange={(e) => updateKeyboardSetting('volume', Number(e.target.value))}
              onMouseUp={() =>
                keyboardSound.preview(keyboardSettings.soundId, keyboardSettings.volume || 60)
              }
              onTouchEnd={() =>
                keyboardSound.preview(keyboardSettings.soundId, keyboardSettings.volume || 60)
              }
              className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer disabled:opacity-40"
            />
            <div className="flex justify-between font-mono text-[9px] text-[#555869]">
              <span>{t('settings.customization.volumeMute')}</span>
              <span>{t('settings.customization.volumeStandard')}</span>
              <span>{t('settings.customization.volumeMax')}</span>
            </div>
          </div>

          {/* LIVE TYPING TEST AREA */}
          <div className="pt-2">
            <div className="p-4 bg-[#141622] border border-[#262a39] space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-['Space_Grotesk'] text-xs font-bold text-white uppercase">
                  {t('settings.customization.liveTest')}
                </div>
                <span
                  className={`font-mono text-[10px] font-bold ${keyboardSettings.enabled ? 'text-[#00f59b]' : 'text-[#8c90a4]'}`}
                >
                  {keyboardSettings.enabled
                    ? t('settings.customization.activeEverywhere')
                    : t('settings.customization.activeTestOnly')}
                </span>
              </div>
              <input
                type="text"
                placeholder={t('settings.customization.testPlaceholder')}
                // This area plays its own sound (even when sound is off elsewhere): the global listener ignores it
                data-keyboard-sound="self"
                onKeyDown={(e) => {
                  if (!e.repeat && isSoundKey(e)) {
                    keyboardSound.playKeystroke(
                      keyboardSettings.soundId,
                      keyboardSettings.volume || 60,
                      true,
                      e.key,
                      'down',
                    );
                  }
                }}
                onKeyUp={(e) => {
                  if (isSoundKey(e)) {
                    keyboardSound.playKeystroke(
                      keyboardSettings.soundId,
                      keyboardSettings.volume || 60,
                      true,
                      e.key,
                      'up',
                    );
                  }
                }}
                className="w-full bg-[#1b1f2e] border border-[#2c3144] focus:border-[#00f59b] px-3 py-2 text-xs text-white font-mono outline-none transition"
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
