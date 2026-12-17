import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react';
import {
  Headphones,
  Maximize2,
  Menu,
  MessageSquare,
  MicOff,
  Minimize2,
  MonitorUp,
  Sparkles,
  UserPlus,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import type { Channel, VoiceParticipant } from '@kzzt/shared';
import { getAvatarUrl } from '../lib/api';
import { canShareScreen } from '../lib/audioSettings';
import type { PeerConnState } from '../lib/voiceIce';
import { AvatarFrame } from './AvatarFrame';
import { PeerLinkBadge, VideoFeed } from './CallMedia';
import {
  CallStage,
  OverflowTile,
  cameraTileKey,
  resolveStageFocus,
  screenTileKey,
  type CallTile,
} from './CallStage';
import { FitGrid } from './FitGrid';
import { Tooltip } from './Tooltip';
import { useTranslation } from 'react-i18next';

interface VoiceChannelViewProps {
  channel: Channel;
  /** We are connected to this channel (otherwise: join screen) */
  isConnectedHere: boolean;
  voiceDurationLabel: string;
  voiceParticipants: VoiceParticipant[];
  selfId: string | undefined;
  /** Our own voice state (more up to date than our entry in voiceParticipants) */
  self: {
    isMuted: boolean;
    isDeafened: boolean;
    isScreenSharing: boolean;
    isVideoEnabled: boolean;
  };
  localVideoStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteStreams: Record<string, { videoStream?: MediaStream; screenStream?: MediaStream }>;
  peerConnStates: Record<string, PeerConnState>;
  speakingUsers: Set<string>;
  /** Tile shown large, picked with a click (null: screen share first) */
  stageFocusKey: string | null;
  onStageFocus: (key: string | null) => void;
  isVoiceChatOpen: boolean;
  voiceChatUnread: number;
  voiceChatWidth: number;
  isResizingVoiceChat: boolean;
  voiceChatContainerRef: RefObject<HTMLDivElement | null>;
  onToggleChat: (open: boolean) => void;
  onStartResizeChat: (e: MouseEvent) => void;
  onResetChatWidth: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  renderControls: () => ReactNode;
  renderChat: () => ReactNode;
  onOpenMobileNav: () => void;
  onJoin: () => void;
  onInvite: () => void;
  onToggleScreenShare: () => void;
  onParticipantContextMenu: (e: MouseEvent, userId: string) => void;
}

/** A server voice channel: header, participant stage and controls, side text chat. */
export function VoiceChannelView({
  channel,
  isConnectedHere,
  voiceDurationLabel,
  voiceParticipants,
  selfId,
  self,
  localVideoStream,
  localScreenStream,
  remoteStreams,
  peerConnStates,
  speakingUsers,
  stageFocusKey,
  onStageFocus,
  isVoiceChatOpen,
  voiceChatUnread,
  voiceChatWidth,
  isResizingVoiceChat,
  voiceChatContainerRef,
  onToggleChat,
  onStartResizeChat,
  onResetChatWidth,
  isFullscreen,
  onToggleFullscreen,
  renderControls,
  renderChat,
  onOpenMobileNav,
  onJoin,
  onInvite,
  onToggleScreenShare,
  onParticipantContextMenu,
}: VoiceChannelViewProps) {
  const { t } = useTranslation();
  return (
    <div className="@container/voice flex-1 flex flex-col min-w-0 min-h-0 h-full max-h-full bg-[#141620] relative overflow-hidden">
      {/* Voice channel header */}
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3 border-b border-[#262a39] bg-[#161822] shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="md:hidden w-11 h-11 flex items-center justify-center -ml-1 text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer touch-manipulation"
            title={t('app.openTheNavigationMenu')}
          >
            <Menu className="w-5 h-5" />
          </button>
          <Volume2 className="w-5 h-5 text-[#00f59b] animate-pulse shrink-0" />
          <div className="min-w-0">
            <h2 className="font-['Space_Grotesk'] font-bold text-base text-white uppercase tracking-wide flex items-center gap-2 min-w-0">
              <span className="truncate">{channel.name}</span>
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {isConnectedHere && (
            // Phone only: on desktop, the duration is already next to the channel name on the left
            <div className="md:hidden flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1d212e] border border-[#2c3245] text-xs font-mono text-[#00f59b]">
              <span className="w-2 h-2 rounded-full bg-[#00f59b] animate-ping" />
              <span>{voiceDurationLabel}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => onToggleChat(!isVoiceChatOpen)}
            title={
              isVoiceChatOpen
                ? t('voiceChannelView.hideTheTextChat')
                : t('voiceChannelView.showTheChannelsTextChat')
            }
            aria-label={
              voiceChatUnread > 0
                ? t('voiceChannelView.chatUnread', { count: voiceChatUnread })
                : undefined
            }
            className={`relative min-w-10 min-h-10 sm:min-w-0 sm:min-h-0 p-2 sm:px-3 sm:py-2 border transition cursor-pointer flex items-center justify-center gap-1.5 text-xs font-mono touch-manipulation ${
              isVoiceChatOpen
                ? 'border-[#00f59b] bg-[#00f59b]/10 text-[#00f59b]'
                : `border-[#2c3144] bg-[#1e2230] hover:text-[#00f59b] ${voiceChatUnread > 0 ? 'text-white font-bold' : 'text-[#7a7d8d]'}`
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden sm:inline">{t('voiceChannelView.chat')}</span>
            {voiceChatUnread > 0 && (
              <span className="absolute -top-2 -right-2 min-w-4.5 h-4.5 px-1 rounded-full bg-[#00f59b] text-black font-mono text-[10px] font-bold flex items-center justify-center border-2 border-[#161822] shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.6)] pointer-events-none">
                {voiceChatUnread > 99 ? '99+' : voiceChatUnread}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Voice channel body (chat next to the stage when there is room, otherwise on top of it) */}
      <div
        ref={voiceChatContainerRef}
        className="@container/voicebody relative flex-1 flex min-h-0 overflow-hidden"
        // Actual chat width: the chosen one, always leaving 22rem of stage visible
        style={
          {
            '--voice-chat-width': `${voiceChatWidth}px`,
            '--voice-chat-inset': 'min(var(--voice-chat-width), calc(100% - 22rem))',
          } as CSSProperties
        }
      >
        {/* Stage / participant grid: reference container for the layout (@container) */}
        <div className="@container group/stage relative flex-1 min-w-0 flex flex-col justify-between p-4 sm:p-6 overflow-hidden">
          {!isConnectedHere ? (
            /* User not yet connected to this channel */
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <div className="w-20 h-20 rounded-full border border-[#00f59b]/30 bg-[#00f59b]/5 flex items-center justify-center text-[#00f59b] mb-4 shadow-[0_0_24px_rgba(var(--theme-color-rgb,0,245,155),0.15)] animate-pulse">
                <Volume2 className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-bold font-['Space_Grotesk'] text-white uppercase tracking-wider mb-2">
                {t('voiceChannelView.youAreNotConnectedTo')}
              </h3>
              <p className="text-xs font-mono text-[#717588] max-w-sm mb-6 leading-relaxed">
                {t('voiceChannelView.clickToJoinTheVoice')}
              </p>
              <button
                onClick={onJoin}
                className="clip-chamfer bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase px-6 py-3.5 tracking-wider transition-all neon-glow cursor-pointer flex items-center gap-2"
              >
                <Volume2 className="w-4 h-4" />
                <span>{t('voiceChannelView.joinTheVoiceChannel')}</span>
              </button>
            </div>
          ) : (
            /* Grid of connected participants and screen share stage */
            <>
              {(() => {
                // Channel tiles: everyone's camera (or avatar), and each screen share
                const stageTiles: CallTile[] = [];
                // Yourself first, the others in order of arrival
                const channelParticipants = voiceParticipants
                  .filter((vp) => vp.channelId === channel.id)
                  .sort((a, b) => Number(b.userId === selfId) - Number(a.userId === selfId));
                for (const p of channelParticipants) {
                  const isSelf = p.userId === selfId;
                  const tileBase = {
                    userId: p.userId,
                    name: p.username,
                    avatarUrl: p.avatarUrl,
                    isSelf,
                  };
                  stageTiles.push({
                    ...tileBase,
                    key: cameraTileKey(p.userId),
                    kind: 'camera',
                    stream: isSelf
                      ? localVideoStream
                      : remoteStreams[p.userId]?.videoStream || null,
                    videoOn: isSelf ? self.isVideoEnabled : !!p.isVideoEnabled,
                    muted: isSelf ? self.isMuted : p.isMuted,
                    speaking: speakingUsers.has(p.userId),
                    linkState: peerConnStates[p.userId],
                  });
                  if (isSelf ? self.isScreenSharing : p.isScreenSharing) {
                    stageTiles.push({
                      ...tileBase,
                      key: screenTileKey(p.userId),
                      kind: 'screen',
                      stream: isSelf
                        ? localScreenStream
                        : remoteStreams[p.userId]?.screenStream || null,
                      videoOn: true,
                    });
                  }
                }
                const stageFocus = resolveStageFocus(stageTiles, stageFocusKey);

                return (
                  /* The stage fits the area, without scrolling; the controls stay at the bottom */
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {/* Adaptive stage area */}
                    {!stageFocus ? (
                      /* Grid that fits the area: blocks shrink with the number of participants */
                      <FitGrid
                        count={channelParticipants.length === 1 ? 2 : channelParticipants.length}
                        gap={16}
                        minTileWidth={150}
                        maxTileWidth={1030}
                        className="flex-1 min-h-0 w-full py-2"
                      >
                        {({ visible, tileWidth, tileHeight }) => {
                          const hasOneParticipant = channelParticipants.length === 1;
                          const tileSize = { width: tileWidth, height: tileHeight };
                          // Avatar proportional to the block, in the space left above the name
                          const avatarSize = Math.round(
                            Math.min(144, Math.max(28, (tileHeight - 72) * 0.85)),
                          );
                          const avatarStyle = {
                            width: avatarSize,
                            height: avatarSize,
                            fontSize: Math.round(avatarSize * 0.3),
                          };
                          // Small blocks: tighter margins and name to leave room for the avatar
                          const compactTile = tileHeight < 160;
                          const tileBadge = compactTile
                            ? 'bottom-1.5 left-1.5 px-2 py-1 text-[10px]'
                            : 'bottom-3.5 left-3.5 px-3 py-1.5 text-xs';

                          return (
                            <>
                              {channelParticipants.slice(0, visible).map((p) => {
                                const isSelf = p.userId === selfId;
                                const effectiveMuted = isSelf ? self.isMuted : p.isMuted;
                                const effectiveDeafened = isSelf ? self.isDeafened : p.isDeafened;
                                const effectiveVideo = isSelf
                                  ? self.isVideoEnabled
                                  : !!p.isVideoEnabled;
                                const isSpeaking = speakingUsers.has(p.userId);
                                const videoStream = isSelf
                                  ? localVideoStream
                                  : remoteStreams[p.userId]?.videoStream || null;

                                return (
                                  <div
                                    key={p.userId}
                                    onClick={() => onStageFocus(cameraTileKey(p.userId))}
                                    onContextMenu={(e) => onParticipantContextMenu(e, p.userId)}
                                    style={tileSize}
                                    className={`relative cursor-pointer rounded-sm bg-[#1a1d29] border overflow-hidden flex flex-col items-center justify-center ${compactTile ? 'p-1.5' : 'p-4'} transition-all duration-300 shadow-2xl ${
                                      isSpeaking
                                        ? 'border-[#00f59b] shadow-[0_0_30px_rgba(var(--theme-color-rgb,0,245,155),0.25)] ring-1 ring-[#00f59b]/40'
                                        : 'border-[#2c3144] hover:border-[#383f58]'
                                    }`}
                                  >
                                    {!isSelf && (
                                      <PeerLinkBadge
                                        state={peerConnStates[p.userId]}
                                        position="top-[30px] left-[30px]"
                                      />
                                    )}
                                    {effectiveVideo ? (
                                      /* Webcam display (live stream) */
                                      <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
                                        {videoStream ? (
                                          <VideoFeed
                                            stream={videoStream}
                                            mirrored={isSelf}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <div className="flex flex-col items-center justify-center text-[#717588] gap-2 p-4 text-center">
                                            <Video className="w-10 h-10 text-[#00f59b] animate-pulse" />
                                            <span className="text-xs font-mono text-[#a0a3b5]">
                                              {t('voiceChannelView.cameraFeedFrom')} {p.username}...
                                            </span>
                                          </div>
                                        )}

                                        {/* Badge with the name at the bottom left of the video */}
                                        <div
                                          className={`absolute ${tileBadge} flex items-center gap-2 bg-[#000000]/80 backdrop-blur-md rounded-lg border border-white/10 font-mono text-white shadow-lg`}
                                        >
                                          {effectiveMuted ? (
                                            <MicOff className="w-3.5 h-3.5 text-rose-400" />
                                          ) : (
                                            <span className="w-2 h-2 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b]" />
                                          )}
                                          <span className="font-['Space_Grotesk'] font-bold uppercase truncate max-w-[150px]">
                                            {p.username}
                                          </span>
                                        </div>
                                      </div>
                                    ) : (
                                      /* Enlarged avatar block with a badge at the bottom left */
                                      <div
                                        className={`relative flex flex-col items-center justify-center w-full h-full ${compactTile ? 'pb-7' : 'pb-8'}`}
                                      >
                                        <div className="relative">
                                          {p.avatarUrl ? (
                                            <img
                                              src={getAvatarUrl(p.avatarUrl)}
                                              alt={p.username}
                                              style={avatarStyle}
                                              className="rounded-full object-cover border-2 border-[#2c3144] shadow-2xl"
                                            />
                                          ) : (
                                            <div
                                              style={avatarStyle}
                                              className="rounded-full border-2 border-[#2c3144] bg-[#222636] text-[#a0a3b5] flex items-center justify-center font-['Space_Grotesk'] font-bold shadow-2xl"
                                            >
                                              {p.username.charAt(0).toUpperCase()}
                                            </div>
                                          )}
                                          <AvatarFrame userId={p.userId} />
                                        </div>

                                        {/* Badge with the name and mic state at the bottom left of the card */}
                                        <div
                                          className={`absolute ${tileBadge} flex items-center gap-2 bg-[#141620]/85 backdrop-blur-md rounded-lg border border-white/10 font-mono text-white shadow-xl`}
                                        >
                                          {effectiveMuted ? (
                                            <MicOff className="w-3.5 h-3.5 text-rose-400" />
                                          ) : effectiveDeafened ? (
                                            <Headphones className="w-3.5 h-3.5 text-rose-400" />
                                          ) : (
                                            <span className="w-2 h-2 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b]" />
                                          )}
                                          <span className="font-['Space_Grotesk'] font-bold uppercase truncate max-w-[150px]">
                                            {p.username}
                                          </span>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}

                              {/* "Inviter des amis" companion tile shown when there is only one participant */}
                              {hasOneParticipant && (
                                <div
                                  style={tileSize}
                                  className="relative rounded-sm bg-[#181a26]/80 border border-[#2b2f42] flex flex-col items-center justify-center p-6 text-center shadow-2xl group overflow-hidden"
                                >
                                  {/* Subtle glow */}
                                  <div className="absolute w-48 h-48 bg-[#00f59b]/5 rounded-full blur-[64px] pointer-events-none" />

                                  {/* Central illustration */}
                                  <div className="relative mb-5">
                                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-sm bg-[#1e2232] border border-[#2d3248] flex items-center justify-center text-[#00f59b] shadow-[0_0_30px_rgba(var(--theme-color-rgb,0,245,155),0.15)] group-hover:scale-105 transition-transform duration-300">
                                      <Sparkles className="w-10 h-10 sm:w-12 sm:h-12 text-[#00f59b] animate-pulse" />
                                    </div>
                                    <span className="absolute -bottom-1 -right-1 p-1.5 bg-[#00f59b] text-black rounded-sm shadow-lg">
                                      <UserPlus className="w-4 h-4" />
                                    </span>
                                  </div>

                                  <h4 className="font-['Space_Grotesk'] font-bold text-sm sm:text-base text-white uppercase tracking-wider mb-6">
                                    {t('voiceChannelView.channelReadyWaitingForPeople')}
                                  </h4>

                                  <div className="flex flex-wrap items-center justify-center gap-3">
                                    <button
                                      type="button"
                                      onClick={onInvite}
                                      className="rounded-sm px-4 py-2.5 bg-[#1e2232] hover:bg-[#00f59b] text-white hover:text-black border border-[#2e3348] hover:border-[#00f59b] text-xs font-['Space_Grotesk'] font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer shadow-lg"
                                    >
                                      <UserPlus className="w-4 h-4" />
                                      <span>{t('voiceChannelView.inviteToTheVoiceChannel')}</span>
                                    </button>

                                    {canShareScreen() && (
                                      <button
                                        type="button"
                                        onClick={onToggleScreenShare}
                                        className="rounded-sm px-4 py-2.5 bg-[#1e2232] hover:bg-white text-white hover:text-black border border-[#2e3348] hover:border-white text-xs font-['Space_Grotesk'] font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer shadow-lg"
                                      >
                                        <MonitorUp className="w-4 h-4" />
                                        <span>
                                          {self.isScreenSharing
                                            ? t('voiceChannelView.stopSharing')
                                            : t('screenShareModal.shareYourScreen')}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                              {visible < channelParticipants.length && (
                                <OverflowTile
                                  hidden={stageTiles
                                    .filter((tile) => tile.kind === 'camera')
                                    .slice(visible)}
                                  onPick={onStageFocus}
                                  style={tileSize}
                                />
                              )}
                            </>
                          );
                        }}
                      </FitGrid>
                    ) : (
                      /* One tile shown large (screen share, or the picked tile) and the others in a bar */
                      <div
                        className={`flex-1 min-h-[320px] w-full flex flex-col py-2 ${isVoiceChatOpen ? '@2xl/voicebody:pr-[var(--voice-chat-inset)]' : ''}`}
                      >
                        <CallStage
                          tiles={stageTiles}
                          focus={stageFocus}
                          onFocus={onStageFocus}
                          canReturnToGrid={!stageTiles.some((tile) => tile.kind === 'screen')}
                          controls={renderControls()}
                          onTileContextMenu={onParticipantContextMenu}
                        />
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Controls in their own area under the stage: they never hide a block.
                  With a mouse, only the buttons appear (sliding up) when hovering the stage;
                  with a finger (no hover), always shown. */}
              <div
                className={`flex flex-wrap items-center justify-center gap-2 pt-3 pb-2 shrink-0 pointer-fine:opacity-0 pointer-fine:translate-y-3 pointer-fine:group-hover/stage:opacity-100 pointer-fine:group-hover/stage:translate-y-0 pointer-fine:group-has-focus-visible/stage:opacity-100 pointer-fine:group-has-focus-visible/stage:translate-y-0 transition-[opacity,translate] duration-300 ease-out ${isVoiceChatOpen ? '@2xl/voicebody:pr-[var(--voice-chat-inset)]' : '@xl:justify-between'}`}
              >
                {/* Quick invite button (on the left when the stage is wide, otherwise on the same row as the controls) */}
                {/* Chat open: only the call controls remain, in the visible part of the stage */}
                <div className={`order-2 @xl:order-none ${isVoiceChatOpen ? 'hidden' : ''}`}>
                  <Tooltip position="top" content={t('voiceChannelView.inviteToTheChannel')}>
                    <button
                      type="button"
                      onClick={onInvite}
                      className="rounded-sm w-11 h-11 flex items-center justify-center bg-[#141622]/95 hover:bg-[#1e2332] text-[#8e92a4] hover:text-[#00f59b] transition-all cursor-pointer shadow-lg"
                    >
                      <UserPlus className="w-5 h-5 text-[#00f59b]" />
                    </button>
                  </Tooltip>
                </div>

                {/* Center control console */}
                <div className="order-1 @xl:order-none flex justify-center">{renderControls()}</div>

                {/* Fullscreen button (on the right when the stage is wide, otherwise in the row) */}
                <div
                  className={`order-3 @xl:order-none hidden ${isVoiceChatOpen ? '' : 'sm:block'}`}
                >
                  <Tooltip
                    position="top"
                    content={
                      isFullscreen
                        ? t('voiceChannelView.exitFullScreen')
                        : t('voiceChannelView.fullScreen')
                    }
                  >
                    <button
                      type="button"
                      onClick={onToggleFullscreen}
                      className={`rounded-sm w-11 h-11 flex items-center justify-center bg-[#141622]/95 hover:bg-[#1e2332] transition-all cursor-pointer shadow-lg ${
                        isFullscreen
                          ? 'text-[#00f59b] shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
                          : 'text-[#8e92a4] hover:text-[#00f59b]'
                      }`}
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-5 h-5" />
                      ) : (
                        <Maximize2 className="w-5 h-5" />
                      )}
                    </button>
                  </Tooltip>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Side drawer with the voice channel's text chat */}
        {isVoiceChatOpen && (
          <div className="absolute inset-y-0 right-0 z-20 w-full @2xl/voicebody:w-[var(--voice-chat-inset)] border-l border-[#262a39] bg-[#151821] shadow-2xl flex flex-col min-h-0 overflow-hidden">
            {/* Width handle (same look as the channel column's) */}
            <div
              onMouseDown={onStartResizeChat}
              onDoubleClick={onResetChatWidth}
              className={`hidden @2xl/voicebody:flex absolute left-0 top-0 bottom-0 w-2 z-30 cursor-col-resize group/resizer touch-none ${isResizingVoiceChat ? 'select-none' : ''}`}
            >
              <div
                className={`w-[2px] h-full transition-colors duration-150 ${
                  isResizingVoiceChat
                    ? 'bg-[#00f59b] shadow-[0_0_12px_#00f59b]'
                    : 'bg-transparent group-hover/resizer:bg-[#00f59b]/50 group-hover/resizer:shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.4)]'
                }`}
              />
            </div>
            <div className="p-3 border-b border-[#262a39] flex items-center justify-between text-xs font-mono text-[#8a8d9f] shrink-0">
              <span>{t('voiceChannelView.voiceChannelChat')}</span>
              <button
                onClick={() => onToggleChat(false)}
                className="hover:text-white"
                title={t('voiceChannelView.closeTheChat')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderChat()}
          </div>
        )}
      </div>
    </div>
  );
}
