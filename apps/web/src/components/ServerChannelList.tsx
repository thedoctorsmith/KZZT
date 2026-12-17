import type { MouseEvent } from 'react';
import {
  ChevronDown,
  Headphones,
  MessageSquare,
  MicOff,
  Plus,
  Settings,
  UserPlus,
  Video,
  Volume2,
} from 'lucide-react';
import type { Channel, MusicActivity, Server, VoiceParticipant } from '@kzzt/shared';
import { getAvatarUrl } from '../lib/api';
import { LiveBadge } from './CallStage';
import { MusicEq } from './music/musicUi';
import { Tooltip } from './Tooltip';
import { UnreadDot, UnreadMark } from './UnreadMarks';
import { useTranslation } from 'react-i18next';

interface ServerChannelListProps {
  server: Server;
  /** Owner or admin of the server: channel settings */
  canManage: boolean;
  activeChannelId: string | null;
  /** Voice channel we are connected to */
  voiceChannelId: string | null;
  unreadChannels: Map<string, { serverId: string; mentions: number }>;
  musicActivity: Record<string, MusicActivity>;
  voiceParticipants: VoiceParticipant[];
  speakingUsers: Set<string>;
  selfId: string | undefined;
  /** Our own voice state (more up to date than our entry in voiceParticipants) */
  self: {
    isMuted: boolean;
    isDeafened: boolean;
    isScreenSharing: boolean;
    isVideoEnabled: boolean;
  };
  voiceChatUnread: number;
  voiceDurationLabel: string;
  onCreateChannel: (type: 'TEXT' | 'VOICE') => void;
  onSelectTextChannel: (channel: Channel) => void;
  onJoinVoice: (channel: Channel) => void;
  onOpenVoiceChat: (channel: Channel) => void;
  onInvite: (channel: Channel) => void;
  onEditChannel: (channel: Channel) => void;
  onChannelContextMenu: (e: MouseEvent, channel: Channel) => void;
  onParticipantContextMenu: (e: MouseEvent, userId: string) => void;
}

/** A server's text and voice channels, with the participants of each voice channel. */
export function ServerChannelList({
  server,
  canManage,
  activeChannelId,
  voiceChannelId,
  unreadChannels,
  musicActivity,
  voiceParticipants,
  speakingUsers,
  selfId,
  self,
  voiceChatUnread,
  voiceDurationLabel,
  onCreateChannel,
  onSelectTextChannel,
  onJoinVoice,
  onOpenVoiceChat,
  onInvite,
  onEditChannel,
  onChannelContextMenu,
  onParticipantContextMenu,
}: ServerChannelListProps) {
  const { t } = useTranslation();
  return (
    <>
      <div>
        <div className="px-1 mb-2 flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-[#636677]">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <ChevronDown className="w-3 h-3 text-[#636677] shrink-0" />
            <span className="truncate">{t('serverChannelList.textChannels')}</span>
            <span className="text-[9px] text-[#00f59b] shrink-0">
              [ {server.channels?.filter((c) => c.type === 'TEXT').length || 0} ]
            </span>
          </div>
          {/* + button to add a text channel directly */}
          <Tooltip position="right" content={t('serverChannelList.createATextChannel')}>
            <button
              type="button"
              onClick={() => onCreateChannel('TEXT')}
              className="p-1 hover:text-[#00f59b] text-[#636677] transition cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        </div>

        <div className="space-y-1">
          {server.channels
            ?.filter((c) => c.type === 'TEXT')
            .map((channel) => {
              const isChannelActive = activeChannelId === channel.id;
              const isChannelUnread = !isChannelActive && unreadChannels.has(channel.id);

              return (
                <div
                  key={channel.id}
                  className={`group w-full h-11 sm:h-[34px] min-h-[44px] sm:min-h-[34px] flex items-center justify-between px-3 border transition-all text-xs font-mono uppercase cursor-pointer shrink-0 rounded-sm touch-manipulation ${
                    isChannelActive
                      ? 'border-[#00f59b]/50 bg-[#00f59b]/10 text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.1)]'
                      : `border-transparent hover:border-[#2e3449] hover:bg-[#1c1f2b] hover:text-[#d3d5de] ${isChannelUnread ? 'text-white font-bold' : 'text-[#7a7d8d]'}`
                  }`}
                  onClick={() => onSelectTextChannel(channel)}
                  onContextMenu={(e) => onChannelContextMenu(e, channel)}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1 mr-1">
                    <span
                      className={`shrink-0 ${isChannelActive ? 'text-[#00f59b]' : isChannelUnread ? 'text-[#a4a7b8]' : 'text-[#484a58]'}`}
                    >
                      #
                    </span>
                    <span className="truncate">{channel.name}</span>
                    {isChannelUnread && (
                      <UnreadMark mentions={unreadChannels.get(channel.id)?.mentions} />
                    )}
                    {musicActivity[channel.id]?.hasTrack && (
                      <Tooltip
                        content={
                          musicActivity[channel.id]!.playing
                            ? t('serverChannelList.musicPlayingInThisChannel')
                            : t('serverChannelList.musicPausedInThisChannel')
                        }
                      >
                        <span className="inline-flex ml-1 shrink-0">
                          <MusicEq paused={!musicActivity[channel.id]!.playing} />
                        </span>
                      </Tooltip>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0 h-7 sm:h-6">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInvite(channel);
                      }}
                      title={t('serverChannelList.inviteAFriendToThis')}
                      className="opacity-100 sm:opacity-0 group-hover:opacity-100 w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center hover:text-[#00f59b] text-[#7a7d8d] hover:bg-[#252938] rounded transition cursor-pointer shrink-0 touch-manipulation"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditChannel(channel);
                        }}
                        title={t('app.channelSettings')}
                        className="opacity-100 sm:opacity-0 group-hover:opacity-100 w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center hover:text-[#00f59b] text-[#7a7d8d] hover:bg-[#252938] rounded transition cursor-pointer shrink-0 touch-manipulation"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {isChannelActive && (
                      <span className="text-[#00f59b] text-[10px] ml-1 leading-none">&gt;&gt;</span>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      <div>
        <div className="px-1 mb-2 flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-[#636677]">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <ChevronDown className="w-3 h-3 text-[#636677] shrink-0" />
            <span className="truncate">{t('serverChannelList.voiceChannels')}</span>
            <span className="text-[9px] text-[#00f59b] shrink-0">
              [ {server.channels?.filter((c) => c.type === 'VOICE').length || 0} ]
            </span>
          </div>
          {/* + button to add a voice channel directly */}
          <Tooltip position="right" content={t('serverChannelList.createAVoiceChannel')}>
            <button
              type="button"
              onClick={() => onCreateChannel('VOICE')}
              className="p-1 hover:text-[#00f59b] text-[#636677] transition cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        </div>

        <div className="space-y-1">
          {server.channels
            ?.filter((c) => c.type === 'VOICE')
            .map((channel) => {
              const isVoiceConnected = voiceChannelId === channel.id;
              // "Selected" (green frame) only if it is the displayed channel, like text channels;
              // connected but not displayed: animated icon, name and duration in green, no frame
              const isVoiceViewed = activeChannelId === channel.id;
              const channelParticipants = voiceParticipants.filter(
                (p) => p.channelId === channel.id,
              );

              return (
                <div key={channel.id} className="space-y-0.5">
                  <div
                    onClick={() => onJoinVoice(channel)}
                    onContextMenu={(e) => onChannelContextMenu(e, channel)}
                    className={`group w-full h-11 sm:h-[34px] min-h-[44px] sm:min-h-[34px] flex items-center justify-between px-3 border transition-all text-xs font-mono uppercase cursor-pointer shrink-0 rounded-sm touch-manipulation ${
                      isVoiceViewed
                        ? 'border-[#00f59b]/50 bg-[#00f59b]/10 text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.1)] font-semibold'
                        : isVoiceConnected
                          ? 'border-transparent text-[#00f59b] font-semibold hover:border-[#2e3449] hover:bg-[#1c1f2b]'
                          : 'border-transparent text-[#7a7d8d] hover:border-[#2e3449] hover:bg-[#1c1f2b] hover:text-[#d3d5de]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1 mr-1">
                      <Volume2
                        className={`w-3.5 h-3.5 shrink-0 ${isVoiceConnected ? 'text-[#00f59b] animate-pulse' : 'text-[#7a7d8d] group-hover:text-[#00f59b]'}`}
                      />
                      <span className="truncate">{channel.name}</span>
                      {isVoiceViewed ? (
                        voiceChatUnread > 0 && <UnreadDot />
                      ) : (
                        <UnreadMark mentions={unreadChannels.get(channel.id)?.mentions} />
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0 h-7 sm:h-6">
                      {/* Voice duration shown when connected and not hovered */}
                      {isVoiceConnected && (
                        <span className="font-mono text-[10px] text-[#00f59b] font-bold group-hover:hidden leading-none">
                          {voiceDurationLabel}
                        </span>
                      )}

                      {/* Actions: chat, invite a friend, settings */}
                      <div className="flex sm:hidden group-hover:flex items-center gap-1 sm:gap-0.5">
                        {/* 1. The channel's text chat */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenVoiceChat(channel);
                          }}
                          title={t('serverChannelList.openTheVoiceChannelsChat')}
                          className="w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center text-[#7a7d8d] hover:text-[#00f59b] hover:bg-[#252938] rounded transition cursor-pointer shrink-0 touch-manipulation"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>

                        {/* 2. Invite a friend */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInvite(channel);
                          }}
                          title={t('serverChannelList.inviteAFriendToThis')}
                          className="w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center text-[#7a7d8d] hover:text-[#00f59b] hover:bg-[#252938] rounded transition cursor-pointer shrink-0 touch-manipulation"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                        </button>

                        {/* 3. Channel settings */}
                        {canManage && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditChannel(channel);
                            }}
                            title={t('app.channelSettings')}
                            className="w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center text-[#7a7d8d] hover:text-[#00f59b] hover:bg-[#252938] rounded transition cursor-pointer shrink-0 touch-manipulation"
                          >
                            <Settings className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Participants connected to the voice channel */}
                  {channelParticipants.length > 0 && (
                    <div className="pl-6 pr-1 py-1 space-y-1 animate-in fade-in">
                      {channelParticipants.map((p) => {
                        const isSelf = p.userId === selfId;
                        const effectiveMuted = isSelf ? self.isMuted : p.isMuted;
                        const effectiveDeafened = isSelf ? self.isDeafened : p.isDeafened;

                        const isSpeaking = speakingUsers.has(p.userId);
                        const speakingRing = isSpeaking
                          ? 'border-[#00f59b] shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.6)]'
                          : 'border-[#272a38]';

                        return (
                          <div
                            key={p.userId}
                            onContextMenu={(e) => onParticipantContextMenu(e, p.userId)}
                            className="flex items-center justify-between px-2 py-1.5 rounded-sm transition-colors duration-150 text-xs bg-[#1a1d29]/60 hover:bg-[#202534]"
                          >
                            <div className="flex items-center gap-2 min-w-0 truncate">
                              <div className="relative shrink-0">
                                {p.avatarUrl ? (
                                  <img
                                    src={getAvatarUrl(p.avatarUrl)}
                                    alt={p.username}
                                    className={`w-5 h-5 rounded-full object-cover border transition-all duration-150 ${speakingRing}`}
                                  />
                                ) : (
                                  <div
                                    className={`w-5 h-5 rounded-full border bg-[#141620] text-[#a0a3b5] flex items-center justify-center font-['Space_Grotesk'] font-bold text-[9px] transition-all duration-150 ${speakingRing}`}
                                  >
                                    {p.username.charAt(0).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <span
                                className={`font-['Space_Grotesk'] text-xs truncate transition-colors duration-150 ${isSpeaking ? 'text-white' : 'text-[#a0a3b5]'}`}
                              >
                                {p.username}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                              {(isSelf ? self.isScreenSharing : p.isScreenSharing) && (
                                <LiveBadge size="xs" />
                              )}
                              {(isSelf ? self.isVideoEnabled : p.isVideoEnabled) && (
                                <span title={t('serverChannelList.cameraOn')}>
                                  <Video className="w-3.5 h-3.5 text-[#00f59b]" />
                                </span>
                              )}
                              {effectiveMuted && (
                                <span title={t('serverChannelList.microphoneOffMuted')}>
                                  <MicOff className="w-3.5 h-3.5 text-rose-400" />
                                </span>
                              )}
                              {effectiveDeafened && (
                                <div
                                  className="relative flex items-center justify-center text-rose-400"
                                  title={t('serverChannelList.headsetOffDeafened')}
                                >
                                  <Headphones className="w-3.5 h-3.5" />
                                  <span className="absolute w-4 h-[1.5px] bg-rose-500 rotate-45 rounded" />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </>
  );
}
