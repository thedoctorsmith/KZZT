import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

import {
  createVoiceChain,
  getSafeAudioStream,
  getVoiceSettings,
  micErrorMessage,
  saveVoiceSettings,
} from '../../lib/audioSettings';
import type { VoiceChain, VoiceProcessingSettings } from '../../lib/audioSettings';
import {
  PTT_TALKING_EVENT,
  matchesPttKey,
  pttKeyLabels,
  releasesPttKey,
} from '../../lib/pushToTalk';
import { CyberSelect } from '../CyberSelect';
import { PushToTalkSettings } from '../PushToTalkSettings';
import { RingtoneSettings } from '../RingtoneSettings';
import { Headphones, Mic, Sliders, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
/** State of the « Voix & Périphériques » tab, kept by the settings window so it survives a tab switch. */
export function useVoiceSettings(isOpen: boolean, onMicTestChange?: (testing: boolean) => void) {
  const { t } = useTranslation();
  const { toast } = useToast();

  // Audio & Voice Processing State (persisted & synced)
  const [voiceSettings, setVoiceSettings] = useState<VoiceProcessingSettings>(() =>
    getVoiceSettings(),
  );
  const [audioInputDevices, setAudioInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceInfo[]>([]);

  // Sync with global changes
  useEffect(() => {
    const handleVoiceSettingsChanged = (e: any) => {
      if (e.detail) {
        setVoiceSettings(e.detail);
      }
    };
    window.addEventListener('kzzt:voice_settings_changed', handleVoiceSettingsChanged as any);
    return () => {
      window.removeEventListener('kzzt:voice_settings_changed', handleVoiceSettingsChanged as any);
    };
  }, []);

  const liveProcessorRef = useRef<VoiceChain | null>(null);
  const feedbackGainRef = useRef<GainNode | null>(null);
  // Push-to-talk mode: the test only lets sound through while the key is held, like in a voice channel
  const pttGateRef = useRef<GainNode | null>(null);

  const updateVoiceSetting = <K extends keyof VoiceProcessingSettings>(
    key: K,
    value: VoiceProcessingSettings[K],
  ) => {
    const updated = saveVoiceSettings({ [key]: value });
    setVoiceSettings(updated);
    if (liveProcessorRef.current) {
      void liveProcessorRef.current.updateSettings(updated);
    }
    if (key === 'outputVolume' && feedbackGainRef.current && audioContextRef.current) {
      feedbackGainRef.current.gain.setTargetAtTime(
        Math.max(0.05, Number(value) / 100),
        audioContextRef.current.currentTime,
        0.02,
      );
    }
  };

  // Live Mic Test State
  const [isTestingMic, setIsTestingMic] = useState(false);
  const [micVolumeLevel, setMicVolumeLevel] = useState<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // List the actual audio devices
  useEffect(() => {
    if (!isOpen) return;

    async function loadDevices() {
      try {
        if (!navigator?.mediaDevices?.enumerateDevices) {
          return;
        }

        // Soft permission request to get the real labels
        try {
          if (navigator?.mediaDevices?.getUserMedia) {
            const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            tempStream.getTracks().forEach((track) => track.stop());
          }
        } catch {}

        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter((d) => d.kind === 'audioinput');
        const outputs = devices.filter((d) => d.kind === 'audiooutput');

        setAudioInputDevices(inputs);
        setAudioOutputDevices(outputs);
      } catch (err) {
        console.warn('Impossible de lister les périphériques audio:', err);
      }
    }

    loadDevices();
  }, [isOpen]);

  useEffect(() => {
    onMicTestChange?.(isTestingMic);
  }, [isTestingMic]);

  // Stop the mic test when the modal closes
  useEffect(() => {
    return () => {
      stopMicTest();
    };
  }, [isOpen]);

  useEffect(() => {
    const gate = pttGateRef.current;
    if (!isTestingMic || !gate) return;
    const ptt = voiceSettings.inputMode === 'ptt';
    gate.gain.value = ptt ? 0 : 1;
    if (!ptt) return;
    let closeTimer: ReturnType<typeof setTimeout> | null = null;
    const open = (on: boolean) => {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
      if (on) gate.gain.value = 1;
      else closeTimer = setTimeout(() => (gate.gain.value = 0), voiceSettings.pttReleaseDelay);
    };
    const onDown = (e: KeyboardEvent) => {
      if (!e.repeat && matchesPttKey(e, voiceSettings.pttKey)) open(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (releasesPttKey(e, voiceSettings.pttKey)) open(false);
    };
    const onBlur = () => open(false);
    // In a voice channel, the app's shortcut (key captured by the system in the desktop app) wins
    const onTalking = (e: Event) => {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
      gate.gain.value = (e as CustomEvent<boolean>).detail ? 1 : 0;
    };
    window.addEventListener(PTT_TALKING_EVENT, onTalking);
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      if (closeTimer) clearTimeout(closeTimer);
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener(PTT_TALKING_EVENT, onTalking);
    };
  }, [isTestingMic, voiceSettings.inputMode, voiceSettings.pttKey, voiceSettings.pttReleaseDelay]);

  // Start the mic test with a VU meter and live noise reduction
  const startMicTest = async () => {
    try {
      stopMicTest();
      const stream = await getSafeAudioStream(voiceSettings);
      micStreamRef.current = stream;

      // Same chain as during a call (BRUIT ZÉRO included): you hear what the others will hear
      const processor = await createVoiceChain(stream, voiceSettings);
      liveProcessorRef.current = processor;
      const audioCtx = processor.audioContext;
      audioContextRef.current = audioCtx;
      if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(processor.processedStream);
      const gate = audioCtx.createGain();
      gate.gain.value = voiceSettings.inputMode === 'ptt' ? 0 : 1;
      source.connect(gate);
      gate.connect(analyser);
      pttGateRef.current = gate;

      // Route to the output (headphones / speakers) for direct monitoring at the output volume
      const feedbackGain = audioCtx.createGain();
      feedbackGain.gain.value = Math.max(0.05, voiceSettings.outputVolume / 100);
      gate.connect(feedbackGain);
      feedbackGain.connect(audioCtx.destination);
      feedbackGainRef.current = feedbackGain;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      setIsTestingMic(true);

      const updateLevel = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const val = dataArray[i];
          if (val !== undefined) {
            sum += val;
          }
        }
        const average = sum / dataArray.length;
        // Normalize to a 0-100 scale
        const normalized = Math.min(100, Math.round((average / 128) * 100));
        setMicVolumeLevel(normalized);

        animFrameRef.current = requestAnimationFrame(updateLevel);
      };

      updateLevel();
    } catch (err: any) {
      toast.error(micErrorMessage(err), t('voiceSettingsTab.audioMicrophone'));
      setIsTestingMic(false);
    }
  };

  const stopMicTest = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (liveProcessorRef.current) {
      liveProcessorRef.current.cleanup();
      liveProcessorRef.current = null;
    }
    feedbackGainRef.current = null;
    pttGateRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setIsTestingMic(false);
    setMicVolumeLevel(0);
  };

  return {
    voiceSettings,
    setVoiceSettings,
    audioInputDevices,
    setAudioInputDevices,
    audioOutputDevices,
    setAudioOutputDevices,
    isTestingMic,
    setIsTestingMic,
    micVolumeLevel,
    setMicVolumeLevel,
    liveProcessorRef,
    feedbackGainRef,
    pttGateRef,
    updateVoiceSetting,
    audioContextRef,
    micStreamRef,
    animFrameRef,
    startMicTest,
    stopMicTest,
  };
}

/** Settings > Voix & Périphériques. */
export function VoiceSettingsTab({ voice }: { voice: ReturnType<typeof useVoiceSettings> }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const {
    voiceSettings,
    audioInputDevices,
    audioOutputDevices,
    isTestingMic,
    micVolumeLevel,
    updateVoiceSetting,
    startMicTest,
    stopMicTest,
  } = voice;
  if (!user) return null;

  return (
    <>
      <div className="max-w-xl space-y-6 animate-in fade-in duration-200">
        <div>
          <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
            {t('voiceSettingsTab.audioDevicesVoice')}
          </h2>
        </div>

        {/* Mic selection */}
        <div className="space-y-4">
          <div>
            <label className="block font-mono text-xs uppercase text-[#85899c] mb-1.5 flex items-center gap-2">
              <Mic className="w-3.5 h-3.5 text-[#00f59b]" />
              <span>{t('voiceSettingsTab.inputDeviceMicrophone')}</span>
            </label>
            <CyberSelect
              ariaLabel={t('voiceSettingsTab.inputDeviceMicrophone2')}
              value={voiceSettings.selectedInputId}
              onChange={(deviceId) => {
                updateVoiceSetting('selectedInputId', deviceId);
                if (isTestingMic) stopMicTest();
              }}
              options={[
                { value: 'default', label: t('voiceSettingsTab.systemDefaultMicrophone') },
                ...audioInputDevices
                  .filter((d) => d.deviceId && d.deviceId !== 'default')
                  .map((d, idx) => ({
                    value: d.deviceId,
                    label: d.label || t('voiceSettingsTab.microphone', { v1: idx + 1 }),
                  })),
              ]}
            />
          </div>

          {/* Input volume */}
          <div>
            <div className="flex items-center justify-between font-mono text-xs text-[#85899c] mb-1">
              <span>{t('voiceSettingsTab.inputVolume')}</span>
              <span className="text-[#00f59b]">{voiceSettings.inputVolume}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={voiceSettings.inputVolume}
              onChange={(e) => updateVoiceSetting('inputVolume', Number(e.target.value))}
              className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer"
            />
          </div>

          {/* LIVE MIC TEST WITH VU METER */}
          <div className="p-4 bg-[#141622] border border-[#262a39] space-y-3">
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-['Space_Grotesk'] text-xs font-bold text-white uppercase">
                  {t('voiceSettingsTab.microphoneTest')}
                </div>
              </div>

              <button
                type="button"
                onClick={isTestingMic ? stopMicTest : startMicTest}
                className={`shrink-0 whitespace-nowrap px-3 py-2 sm:py-1.5 text-xs font-mono font-bold transition cursor-pointer clip-chamfer-sm ${
                  isTestingMic
                    ? 'bg-rose-500 text-white hover:bg-rose-600'
                    : 'bg-[#00f59b] text-black hover:bg-white neon-glow'
                }`}
              >
                {isTestingMic
                  ? t('voiceSettingsTab.stopTheTest')
                  : t('voiceSettingsTab.testTheMicrophone')}
              </button>
            </div>

            {/* REALTIME VU METER */}
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-[9px] text-[#555869]">
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
              </div>
              <div className="w-full h-3 bg-[#181a26] border border-[#262a39] overflow-hidden flex items-center p-0.5 gap-0.5">
                {Array.from({ length: 30 }).map((_, idx) => {
                  const threshold = (idx / 30) * 100;
                  const isActive = isTestingMic && micVolumeLevel >= threshold;
                  const isHigh = idx > 24;
                  return (
                    <div
                      key={idx}
                      className={`flex-1 h-full transition-colors duration-75 ${
                        isActive
                          ? isHigh
                            ? 'bg-amber-400'
                            : 'bg-[#00f59b] shadow-[0_0_6px_#00f59b]'
                          : 'bg-[#222636]'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
            {isTestingMic && voiceSettings.inputMode === 'ptt' && (
              <p className="font-mono text-[10px] text-[#85899c]">
                {t('voiceSettingsTab.hold')} {pttKeyLabels(voiceSettings.pttKey).join(' + ')}{' '}
                {t('voiceSettingsTab.toHearYourself')}
              </p>
            )}
          </div>

          <PushToTalkSettings settings={voiceSettings} onChange={updateVoiceSetting} />

          {/* Output selection */}
          <div className="pt-2">
            <label className="block font-mono text-xs uppercase text-[#85899c] mb-1.5 flex items-center gap-2">
              <Headphones className="w-3.5 h-3.5 text-[#00f59b]" />
              <span>{t('voiceSettingsTab.outputDeviceHeadsetSpeaker')}</span>
            </label>
            <CyberSelect
              ariaLabel={t('voiceSettingsTab.outputDeviceHeadsetOrSpeaker')}
              value={voiceSettings.selectedOutputId}
              onChange={(deviceId) => updateVoiceSetting('selectedOutputId', deviceId)}
              options={[
                { value: 'default', label: t('voiceSettingsTab.defaultHeadsetSpeakers') },
                ...audioOutputDevices
                  .filter((d) => d.deviceId && d.deviceId !== 'default')
                  .map((d, idx) => ({
                    value: d.deviceId,
                    label: d.label || t('voiceSettingsTab.speaker', { v1: idx + 1 }),
                  })),
              ]}
            />
          </div>

          {/* Output volume */}
          <div>
            <div className="flex items-center justify-between font-mono text-xs text-[#85899c] mb-1">
              <span>{t('voiceSettingsTab.outputVolume')}</span>
              <span className="text-[#00f59b]">{voiceSettings.outputVolume}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={voiceSettings.outputVolume}
              onChange={(e) => updateVoiceSetting('outputVolume', Number(e.target.value))}
              className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer"
            />
          </div>

          <div className="pt-4 border-t border-[#262a39]">
            <RingtoneSettings settings={voiceSettings} onChange={updateVoiceSetting} />
          </div>

          {/* SECTION: BRUIT ZÉRO */}
          <div className="pt-4 border-t border-[#262a39] space-y-4">
            {/* BRUIT ZÉRO card (AI noise reduction, run on the device) */}
            <div
              className={`p-4 border transition-all duration-200 relative overflow-hidden ${
                voiceSettings.bruitZeroEnabled
                  ? 'bg-[#141b24] border-[#00f59b]/50 shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.12)]'
                  : 'bg-[#141622] border-[#262a39]'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Sparkles
                      className={`w-4 h-4 ${voiceSettings.bruitZeroEnabled ? 'text-[#00f59b] animate-pulse' : 'text-[#717588]'}`}
                    />
                    <span className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase tracking-wider">
                      {t('voiceSettingsTab.zeroNoise')}
                    </span>
                    <span className="font-mono text-[9px] text-[#00f59b] bg-[#00f59b]/10 border border-[#00f59b]/30 px-1.5 py-0.5 rounded">
                      {t('voiceSettingsTab.ai')}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[#8c90a3] leading-relaxed">
                    {t('voiceSettingsTab.removesBackgroundNoiseKeyboardFan')}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    updateVoiceSetting('bruitZeroEnabled', !voiceSettings.bruitZeroEnabled);
                    // The test mic must be reopened to change the browser's noise suppression
                    if (isTestingMic) stopMicTest();
                  }}
                  className={`w-12 h-6 flex items-center p-1 rounded-full transition-colors cursor-pointer shrink-0 ${
                    voiceSettings.bruitZeroEnabled ? 'bg-[#00f59b]' : 'bg-[#2a2e40]'
                  }`}
                  title={t('voiceSettingsTab.turnZeroNoiseOnOr')}
                  aria-pressed={voiceSettings.bruitZeroEnabled}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-black shadow-md transition-transform duration-200 ${
                      voiceSettings.bruitZeroEnabled ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Strength slider (noise gate between sentences) */}
              {voiceSettings.bruitZeroEnabled && (
                <div className="mt-4 pt-3 border-t border-[#222738] space-y-2 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between font-mono text-xs text-[#85899c]">
                    <span className="flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-[#00f59b]" />
                      <span>{t('voiceSettingsTab.silenceBetweenSentences')}</span>
                    </span>
                    <span className="text-[#00f59b] font-bold">
                      {voiceSettings.noiseReductionIntensity}%
                      <span className="text-[10px] text-[#717588] font-normal ml-1.5">
                        {voiceSettings.noiseReductionIntensity < 40
                          ? t('voiceSettingsTab.light')
                          : voiceSettings.noiseReductionIntensity < 75
                            ? t('voiceSettingsTab.balanced')
                            : voiceSettings.noiseReductionIntensity < 90
                              ? t('voiceSettingsTab.studio')
                              : t('voiceSettingsTab.maximum')}
                      </span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    step="5"
                    value={voiceSettings.noiseReductionIntensity}
                    onChange={(e) =>
                      updateVoiceSetting('noiseReductionIntensity', Number(e.target.value))
                    }
                    className="w-full accent-[#00f59b] bg-[#222738] h-1.5 cursor-pointer"
                  />
                  <div className="flex justify-between font-mono text-[9px] text-[#555869]">
                    <span>{t('voiceSettingsTab.n10NaturalVoice')}</span>
                    <span>{t('voiceSettingsTab.n60Recommended')}</span>
                    <span>{t('voiceSettingsTab.n100FullIsolation')}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
