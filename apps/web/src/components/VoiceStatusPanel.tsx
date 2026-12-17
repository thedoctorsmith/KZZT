import { type Channel, type FriendUser, type Server } from '@kzzt/shared';
import { MonitorUp, PhoneOff, Radio, Video, VideoOff } from 'lucide-react';
import { isDmCallChannel, peerAsFriend, type DmCallState } from '../lib/dmCall';
import { setStoredNav } from '../lib/navStorage';
import { Tooltip } from './Tooltip';
import { canShareScreen } from '../lib/audioSettings';
import type { StateSetter } from '../lib/uiTypes';
import { useTranslation } from 'react-i18next';

/** "Voice connected" panel above the profile: current channel or call, camera, screen, hang up. */
export function VoiceStatusPanel({
  activeVoiceChannel,
  activeVoiceServer,
  activeServer,
  dmCall,
  isVideoEnabled,
  isScreenSharing,
  toggleVideo,
  toggleScreenShare,
  handleLeaveVoiceChannel,
  selectDmFriend,
  setActiveChannel,
}: {
  activeVoiceChannel: Channel | null;
  activeVoiceServer: Server | null;
  activeServer: Server | null;
  dmCall: DmCallState | null;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  toggleVideo: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  handleLeaveVoiceChannel: () => void;
  selectDmFriend: (friend: FriendUser) => Promise<void>;
  setActiveChannel: StateSetter<Channel | null>;
}) {
  const { t } = useTranslation();
  return (
    <>
      {/* Voice connected panel (above the user profile) */}
      {activeVoiceChannel && (
        <div className="border-t border-[#262a39] bg-[#12141d] px-3 py-2.5 space-y-2 animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center justify-between">
            <div
              onClick={() => {
                // Private call: back to the conversation with the friend
                if (isDmCallChannel(activeVoiceChannel.id)) {
                  if (dmCall) selectDmFriend(peerAsFriend(dmCall.peer));
                  return;
                }
                setActiveChannel(activeVoiceChannel);
                const targetS = activeVoiceServer || activeServer;
                if (targetS) {
                  setStoredNav({
                    type: 'server',
                    serverId: targetS.id,
                    channelId: activeVoiceChannel.id,
                  });
                }
              }}
              className="flex items-center gap-2 min-w-0 cursor-pointer group"
              title={
                isDmCallChannel(activeVoiceChannel.id)
                  ? t('voiceStatusPanel.showTheCall')
                  : t('voiceStatusPanel.showTheVoiceChannel')
              }
            >
              <div className="text-[#00f59b] shrink-0 animate-pulse">
                <Radio className="w-4 h-4" />
              </div>
              <div className="leading-tight truncate">
                <span className="font-['Space_Grotesk'] font-bold text-xs text-[#00f59b] uppercase block tracking-wider group-hover:underline">
                  {isDmCallChannel(activeVoiceChannel.id)
                    ? t('voiceStatusPanel.privateCall')
                    : t('voiceStatusPanel.openFrequency')}
                </span>
                <span className="font-mono text-[10px] text-[#7a7d8d] truncate block">
                  {isDmCallChannel(activeVoiceChannel.id)
                    ? `@${activeVoiceChannel.name}`
                    : `${activeVoiceChannel.name} / ${activeVoiceServer?.name || activeServer?.name}`}
                </span>
              </div>
            </div>

            <div className="flex items-center shrink-0">
              <Tooltip
                position="top"
                content={
                  isDmCallChannel(activeVoiceChannel.id)
                    ? t('voiceStatusPanel.hangUp')
                    : t('voiceStatusPanel.disconnectFromTheVoiceChannel')
                }
              >
                <button
                  onClick={handleLeaveVoiceChannel}
                  className="rounded-sm p-1.5 bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 transition cursor-pointer"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            </div>
          </div>

          {/* Quick action row (video and screen) */}
          <div
            className={`grid ${canShareScreen() ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 pt-1 border-t border-[#222534]`}
          >
            <Tooltip
              position="top"
              content={
                isVideoEnabled
                  ? t('voiceStatusPanel.turnOffTheCamera')
                  : t('voiceStatusPanel.turnOnTheCamera')
              }
            >
              <button
                type="button"
                onClick={toggleVideo}
                className={`rounded-sm flex items-center justify-center gap-1.5 py-1.5 border text-xs font-mono transition cursor-pointer ${
                  isVideoEnabled
                    ? 'bg-[#00f59b]/15 border-[#00f59b] text-[#00f59b] shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                    : 'bg-[#1a1d29] hover:bg-[#222738] border-[#2a2f42] hover:border-[#00f59b]/40 text-[#8a8d9f] hover:text-white'
                }`}
              >
                {isVideoEnabled ? (
                  <VideoOff className="w-3.5 h-3.5" />
                ) : (
                  <Video className="w-3.5 h-3.5" />
                )}
                <span>{t('linkPreviewEmbed.video')}</span>
              </button>
            </Tooltip>
            {/* Screen sharing: not on iPhone */}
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
                  onClick={toggleScreenShare}
                  className={`rounded-sm flex items-center justify-center gap-1.5 py-1.5 border text-xs font-mono transition cursor-pointer ${
                    isScreenSharing
                      ? 'bg-[#00f59b]/15 border-[#00f59b] text-[#00f59b] shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                      : 'bg-[#1a1d29] hover:bg-[#222738] border-[#2a2f42] hover:border-[#00f59b]/40 text-[#8a8d9f] hover:text-white'
                  }`}
                >
                  <MonitorUp className="w-3.5 h-3.5" />
                  <span>{t('voiceStatusPanel.screen')}</span>
                </button>
              </Tooltip>
            )}
          </div>
        </div>
      )}
    </>
  );
}
