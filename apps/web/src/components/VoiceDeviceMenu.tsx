import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Settings } from 'lucide-react';
import {
  getVoiceSettings,
  saveVoiceSettings,
  type VoiceProcessingSettings,
} from '../lib/audioSettings';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

export type VoiceDeviceKind = 'input' | 'output';

const TEXT = {
  input: {
    get device() {
      return i18n.t('voiceDeviceMenu.inputDevice');
    },
    get volume() {
      return i18n.t('voiceDeviceMenu.inputVolume');
    },
    get fallback() {
      return i18n.t('voiceDeviceMenu.microphone');
    },
  },
  output: {
    get device() {
      return i18n.t('voiceDeviceMenu.outputDevice');
    },
    get volume() {
      return i18n.t('voiceDeviceMenu.systemDefault');
    },
    get fallback() {
      return i18n.t('voiceDeviceMenu.output');
    },
  },
} as const;

/**
 * Quick mic or headphones menu (arrow next to the button): device choice in a side panel,
 * volume, access to the voice settings. The settings are those of Settings › Voice, applied live.
 */
export function VoiceDeviceMenu({
  kind,
  onClose,
  onOpenVoiceSettings,
}: {
  kind: VoiceDeviceKind;
  onClose: () => void;
  onOpenVoiceSettings: () => void;
}) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<VoiceProcessingSettings>(() => getVoiceSettings());
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [isDeviceListOpen, setIsDeviceListOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // Delayed panel close (like the status duration panel): the mouse's path to
  // the panel can leave the row for a moment without closing it
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepDeviceList = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };
  const openDeviceList = () => {
    keepDeviceList();
    setIsDeviceListOpen(true);
  };
  const scheduleCloseDeviceList = () => {
    keepDeviceList();
    closeTimerRef.current = setTimeout(() => setIsDeviceListOpen(false), 250);
  };
  useEffect(() => keepDeviceList, []);
  const idKey = kind === 'input' ? 'selectedInputId' : 'selectedOutputId';
  const volumeKey = kind === 'input' ? 'inputVolume' : 'outputVolume';
  const text = TEXT[kind];

  useEffect(() => {
    const load = () =>
      navigator.mediaDevices
        ?.enumerateDevices()
        .then((all) =>
          setDevices(
            all.filter((d) => d.kind === (kind === 'input' ? 'audioinput' : 'audiooutput')),
          ),
        )
        .catch(() => {});
    load();
    navigator.mediaDevices?.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', load);
  }, [kind]);

  // Click elsewhere (except on the arrow that opened it, which closes it itself) or Escape: close
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-voice-menu-toggle]')) return;
      if (menuRef.current && !menuRef.current.contains(target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const update = (updates: Partial<VoiceProcessingSettings>) =>
    setSettings(saveVoiceSettings(updates));

  // "default": the device chosen by the system (Chrome lists it, WebKit does not: show the first one)
  const others = devices.filter(
    (d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications',
  );
  const systemDevice = devices.find((d) => d.deviceId === 'default') ?? others[0];
  const systemName = systemDevice?.label.replace(/^(Par défaut|Default)\s*-\s*/i, '') || '';
  const selectedId = settings[idKey];
  const selected = selectedId === 'default' ? null : others.find((d) => d.deviceId === selectedId);
  const currentName = selected
    ? selected.label || text.fallback
    : t('voiceDeviceMenu.systemDefault2');
  const options = [
    { id: 'default', name: t('voiceDeviceMenu.systemDefault2'), detail: systemName },
    ...others.map((d, i) => ({
      id: d.deviceId,
      name: d.label || t('voiceDeviceMenu.voiceSettings', { fallback: text.fallback, v2: i + 1 }),
      detail: '',
    })),
  ];

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={text.device}
      className="absolute bottom-full left-2 right-2 mb-2 z-[70] bg-[#151722] border border-[#2e3449] shadow-[0_16px_50px_rgba(0,0,0,0.9)] font-mono text-xs animate-in fade-in zoom-in-95 duration-150"
    >
      {/* Device: the choice panel opens to the right of the menu */}
      <div
        className="relative p-1.5"
        onMouseEnter={keepDeviceList}
        onMouseLeave={scheduleCloseDeviceList}
      >
        <button
          type="button"
          onMouseEnter={openDeviceList}
          onClick={() => setIsDeviceListOpen((v) => !v)}
          aria-expanded={isDeviceListOpen}
          className={`w-full flex items-center gap-2 px-2.5 py-2 text-left transition cursor-pointer ${
            isDeviceListOpen ? 'bg-[#1f2230]' : 'hover:bg-[#1f2230]'
          }`}
        >
          <span className="flex-1 min-w-0">
            <span className="block text-white font-bold uppercase tracking-wider text-[11px]">
              {text.device}
            </span>
            <span className="block text-[#85899c] truncate">{currentName}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[#85899c] shrink-0" />
        </button>

        {isDeviceListOpen && (
          // pl-2: invisible bridge between the menu and the panel, to keep the hover while crossing
          <div
            className="absolute left-full top-0 pl-2 w-72"
            onMouseEnter={keepDeviceList}
            onMouseLeave={scheduleCloseDeviceList}
          >
            <div
              role="menu"
              className="bg-[#151722] border border-[#2e3449] shadow-[0_16px_50px_rgba(0,0,0,0.9)] p-1.5 animate-in fade-in duration-100"
            >
              {options.map((o) => {
                const isSelected = o.id === selectedId || (o.id === 'default' && !selected);
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => update({ [idKey]: o.id })}
                    className="w-full flex items-center gap-3 px-2.5 py-2 text-left hover:bg-[#1f2230] transition cursor-pointer"
                  >
                    <span className="flex-1 min-w-0">
                      <span
                        className={`block truncate ${isSelected ? 'text-white font-bold' : 'text-[#c6c8d4]'}`}
                      >
                        {o.name}
                      </span>
                      {o.detail && (
                        <span className="block text-[#717588] truncate">{o.detail}</span>
                      )}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                        isSelected ? 'border-[#00f59b]' : 'border-[#4a4f63]'
                      }`}
                    >
                      {isSelected && <span className="w-2 h-2 rounded-full bg-[#00f59b]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-[#262a39] px-4 py-3">
        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider mb-2">
          <span className="text-white font-bold">{text.volume}</span>
          <span className="text-[#00f59b]">{settings[volumeKey]}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={settings[volumeKey]}
          onChange={(e) => update({ [volumeKey]: Number(e.target.value) })}
          aria-label={text.volume}
          className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer"
        />
      </div>

      <div className="border-t border-[#262a39] p-1.5">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenVoiceSettings();
          }}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-[#c6c8d4] hover:text-white hover:bg-[#1f2230] transition cursor-pointer uppercase tracking-wider text-[11px] font-bold"
        >
          <Settings className="w-4 h-4 shrink-0" />
          {t('voiceDeviceMenu.voiceSettings2')}
        </button>
      </div>
    </div>
  );
}
