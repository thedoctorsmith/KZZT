import React, { useState } from 'react';
import {
  X,
  Monitor,
  AppWindow,
  Globe,
  Volume2,
  VolumeX,
  ArrowRight,
  Info,
  Music,
} from 'lucide-react';
import { useMusic } from '../lib/music/musicStore';
import { useTranslation } from 'react-i18next';

/**
 * Screen share setup, before the system picker (macOS, Windows or browser).
 * The desktop app cannot list windows itself: the system then shows its own
 * picker, filtered on the chosen type when it allows it.
 */

export type ScreenShareSurface = 'monitor' | 'window' | 'browser';
export type ScreenShareQuality = 'sd30' | 'hd30' | 'hd60';

export interface ScreenShareOptions {
  surface: ScreenShareSurface;
  quality: ScreenShareQuality;
  withAudio: boolean;
}

export const SCREEN_SHARE_QUALITIES: Record<
  ScreenShareQuality,
  {
    label: string;
    width: number;
    height: number;
    frameRate: number;
    maxBitrate: number;
  }
> = {
  sd30: {
    label: 'SD',
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrate: 2_500_000,
  },
  hd30: {
    label: 'HD',
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrate: 4_000_000,
  },
  hd60: {
    label: 'HD+',
    width: 1920,
    height: 1080,
    frameRate: 60,
    maxBitrate: 6_000_000,
  },
};

const STORAGE_KEY = 'kzzt_screen_share_options';
const isDesktopApp = typeof window !== 'undefined' && Boolean((window as any).__TAURI_INTERNALS__);
// Only Chromium engines (Chrome, Edge, Windows app) honor the chosen source type and
// share audio. On Mac (app and Safari) or Firefox, the system picker decides everything:
// the window then only offers the quality.
export const canChooseScreenShareSource =
  typeof navigator !== 'undefined' && 'userAgentData' in navigator;

export function getStoredScreenShareOptions(): ScreenShareOptions {
  const fallback: ScreenShareOptions = { surface: 'window', quality: 'hd30', withAudio: true };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const stored = raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
    // The tab option only exists in a browser
    if (stored.surface === 'browser' && isDesktopApp) stored.surface = 'window';
    if (!(stored.quality in SCREEN_SHARE_QUALITIES)) stored.quality = fallback.quality;
    if (!canChooseScreenShareSource) stored.withAudio = false;
    return stored;
  } catch {
    return fallback;
  }
}

interface ScreenShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: (options: ScreenShareOptions) => void;
}

export function ScreenShareModal({ isOpen, onClose, onStart }: ScreenShareModalProps) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<ScreenShareOptions>(() => getStoredScreenShareOptions());
  // Whole screen with system audio: the shared music being listened to also goes into the stream
  const { listening } = useMusic();
  const musicWarning = Boolean(listening && options.withAudio && options.surface === 'monitor');

  React.useEffect(() => {
    if (isOpen) setOptions(getStoredScreenShareOptions());
  }, [isOpen]);

  if (!isOpen) return null;

  const surfaces: { id: ScreenShareSurface; label: string; icon: React.ReactNode }[] = [
    {
      id: 'monitor',
      label: t('screenShareModal.entireScreen'),
      icon: <Monitor className="w-5 h-5 text-[#00f59b]" />,
    },
    {
      id: 'window',
      label: t('screenShareModal.window'),
      icon: <AppWindow className="w-5 h-5 text-[#00f59b]" />,
    },
    ...(isDesktopApp
      ? []
      : [
          {
            id: 'browser' as const,
            label: t('screenShareModal.tab'),
            icon: <Globe className="w-5 h-5 text-[#00f59b]" />,
          },
        ]),
  ];

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(options));
    } catch (_) {}
    onStart(options);
  };

  const tileClass = (selected: boolean) =>
    `p-3 border flex flex-col items-center gap-1.5 transition text-xs font-mono uppercase cursor-pointer ${
      selected
        ? 'border-[#00f59b] bg-[#00f59b]/10 text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.15)]'
        : 'border-[#2c3144] bg-[#202434] text-[#737686] hover:border-[#383b4e]'
    }`;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#1a1d29] border border-[#2c3144] p-5 sm:p-7 shadow-2xl animate-modal-content"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="screen-share-title"
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />

        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-5">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00f59b] shadow-[0_0_8px_#00f59b]" />
            <span className="font-mono text-[10px] tracking-widest uppercase text-[#00f59b]">
              {t('screenShareModal.broadcastScreen')}
            </span>
          </div>
          <h2
            id="screen-share-title"
            className="text-xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase"
          >
            {t('screenShareModal.shareYourScreen')}
          </h2>
        </div>

        <form onSubmit={handleStart} className="space-y-4">
          {canChooseScreenShareSource && (
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-2">
                {t('screenShareModal.whatToShare')}
              </label>
              <div
                className={`grid gap-3 ${surfaces.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
              >
                {surfaces.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, surface: s.id }))}
                    className={tileClass(options.surface === s.id)}
                    aria-pressed={options.surface === s.id}
                  >
                    {s.icon}
                    <span className="font-bold">{s.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-2">
              {t('screenShareModal.quality')}
            </label>
            <div className="grid grid-cols-3 gap-3">
              {(Object.keys(SCREEN_SHARE_QUALITIES) as ScreenShareQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, quality: q }))}
                  className={tileClass(options.quality === q)}
                  aria-pressed={options.quality === q}
                >
                  <span className="font-bold text-sm text-[#00f59b]">
                    {SCREEN_SHARE_QUALITIES[q].label}
                  </span>
                  <span className="text-[10px] normal-case">
                    {t('screenShareModal.qualityDetail', {
                      height: SCREEN_SHARE_QUALITIES[q].height,
                      fps: SCREEN_SHARE_QUALITIES[q].frameRate,
                    })}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {canChooseScreenShareSource && (
            <button
              type="button"
              onClick={() => setOptions((o) => ({ ...o, withAudio: !o.withAudio }))}
              className="w-full flex items-center justify-between gap-4 p-3 border border-[#2c3144] bg-[#202434] hover:border-[#383b4e] transition cursor-pointer text-left"
              aria-pressed={options.withAudio}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {options.withAudio ? (
                  <Volume2 className="w-4 h-4 text-[#00f59b] shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#737686] shrink-0" />
                )}
                <span className="min-w-0">
                  <span className="block font-mono text-xs uppercase text-white">
                    {t('screenShareModal.shareAudio')}
                  </span>
                  <span className="block font-mono text-[10px] text-[#737686]">
                    {t('screenShareModal.dependingOnYourSystemAudio')}
                  </span>
                </span>
              </span>
              <span
                className={`w-12 h-6 flex items-center p-1 rounded-full transition-colors shrink-0 ${
                  options.withAudio ? 'bg-[#00f59b]' : 'bg-[#2a2e40]'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full bg-black shadow-md transition-transform duration-200 ${
                    options.withAudio ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          )}

          {musicWarning && (
            <div className="flex items-start gap-2 p-3 border border-amber-400/40 bg-amber-400/10 font-mono text-[10px] text-amber-300 leading-relaxed">
              <Music className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{t('screenShareModal.youAreListeningToMusic')}</span>
            </div>
          )}

          <div className="flex items-start gap-2 font-mono text-[10px] text-[#737686] leading-relaxed">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#00f59b]" />
            <span>
              {canChooseScreenShareSource
                ? t('screenShareModal.yourSystemWillThenAsk', {
                    v1:
                      options.surface === 'monitor'
                        ? t('screenShareModal.theScreen')
                        : options.surface === 'window'
                          ? t('screenShareModal.theWindow')
                          : "l'onglet",
                  })
                : t('screenShareModal.yourSystemWillThenAsk2')}
            </span>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3 transition-all duration-200 cursor-pointer neon-glow"
            >
              <span>{t('screenShareModal.startBroadcasting')}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
