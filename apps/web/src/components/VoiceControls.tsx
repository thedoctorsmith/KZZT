import { Headphones, Mic, MicOff, MonitorUp, PhoneOff, Video, VideoOff } from 'lucide-react';
import { shortcutHint } from '../lib/shortcuts';
import { Tooltip } from './Tooltip';
import { canShareScreen } from '../lib/audioSettings';
import { useTranslation } from 'react-i18next';

/** A call's control console (mic, deafen, camera, screen, hang up): voice channel and private call. */
export function VoiceControls({
  hangupLabel,
  isMuted,
  isDeafened,
  isVideoEnabled,
  isScreenSharing,
  onToggleMute,
  onToggleDeafen,
  onToggleVideo,
  onToggleScreenShare,
  onHangup,
}: {
  hangupLabel: string;
  isMuted: boolean;
  isDeafened: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => void;
  onHangup: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="relative flex flex-wrap items-center justify-center gap-2 p-1.5 max-w-full bg-[#141622]/95 backdrop-blur-md border border-[#2c3144] shadow-[0_12px_40px_rgba(0,0,0,0.7)] rounded-sm">
      {/* Micro */}
      <Tooltip
        position="top"
        content={isMuted ? t('userPanel.unmuteMicrophone') : t('app.muteMicrophone')}
        shortcut={shortcutHint('toggleMute')}
      >
        <button
          onClick={onToggleMute}
          className={`w-11 h-11 flex items-center justify-center rounded-sm transition-all duration-150 cursor-pointer ${
            isMuted
              ? 'bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/50 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
              : 'bg-[#1a1d29] hover:bg-[#222738] text-[#8e92a4] hover:text-[#00f59b] border border-[#2c3144] hover:border-[#00f59b]/50'
          }`}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
      </Tooltip>

      {/* Casque / Sourdine */}
      <Tooltip
        position="top"
        content={isDeafened ? t('userPanel.undeafen') : t('userPanel.deafen')}
        shortcut={shortcutHint('toggleDeafen')}
      >
        <button
          onClick={onToggleDeafen}
          className={`w-11 h-11 flex items-center justify-center rounded-sm transition-all duration-150 cursor-pointer relative ${
            isDeafened
              ? 'bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/50 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
              : 'bg-[#1a1d29] hover:bg-[#222738] text-[#8e92a4] hover:text-[#00f59b] border border-[#2c3144] hover:border-[#00f59b]/50'
          }`}
        >
          <Headphones className="w-5 h-5" />
          {isDeafened && (
            <span className="absolute w-6 h-[2px] bg-rose-400 rotate-45 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          )}
        </button>
      </Tooltip>

      {/* Camera */}
      <Tooltip
        position="top"
        content={
          isVideoEnabled
            ? t('voiceStatusPanel.turnOffTheCamera')
            : t('voiceControls.turnOnTheCamera')
        }
      >
        <button
          type="button"
          onClick={onToggleVideo}
          className={`w-11 h-11 flex items-center justify-center rounded-sm transition-all duration-150 cursor-pointer ${
            isVideoEnabled
              ? 'bg-[#00f59b] hover:bg-white text-black border border-[#00f59b] shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.4)]'
              : 'bg-[#1a1d29] hover:bg-[#222738] text-[#8e92a4] hover:text-[#00f59b] border border-[#2c3144] hover:border-[#00f59b]/50'
          }`}
        >
          {isVideoEnabled ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
        </button>
      </Tooltip>

      {/* Screen sharing (not on iPhone: the browser does not allow it) */}
      {canShareScreen() && (
        <Tooltip
          position="top"
          content={
            isScreenSharing
              ? t('voiceStatusPanel.stopSharingYourScreen')
              : t('screenShareModal.shareYourScreen')
          }
        >
          <button
            type="button"
            onClick={onToggleScreenShare}
            className={`w-11 h-11 flex items-center justify-center rounded-sm transition-all duration-150 cursor-pointer ${
              isScreenSharing
                ? 'bg-[#00f59b] hover:bg-white text-black border border-[#00f59b] shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.4)]'
                : 'bg-[#1a1d29] hover:bg-[#222738] text-[#8e92a4] hover:text-[#00f59b] border border-[#2c3144] hover:border-[#00f59b]/50'
            }`}
          >
            <MonitorUp className="w-5 h-5" />
          </button>
        </Tooltip>
      )}

      {/* Disconnect */}
      <Tooltip position="top" content={hangupLabel}>
        <button
          onClick={onHangup}
          className="w-11 h-11 flex items-center justify-center rounded-sm bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/50 hover:border-rose-600 shadow-[0_0_12px_rgba(244,63,94,0.3)] transition-all duration-150 cursor-pointer"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </Tooltip>
    </div>
  );
}
