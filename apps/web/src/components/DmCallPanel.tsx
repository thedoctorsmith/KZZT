import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, MicOff, Phone, PhoneOff, Video } from 'lucide-react';
import type { AuthUser, VoiceParticipant } from '@kzzt/shared';
import type { DmCallState } from '../lib/dmCall';
import type { PeerConnState } from '../lib/voiceIce';
import { CallAvatar } from './CallAvatar';
import { PeerLinkBadge, VideoFeed } from './CallMedia';
import {
  CallStage,
  cameraTileKey,
  resolveStageFocus,
  screenTileKey,
  type CallTile,
} from './CallStage';
import { useTranslation } from 'react-i18next';

const GHOST_BTN =
  'flex items-center justify-center shrink-0 w-8 h-8 border border-[#262a39] rounded text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer touch-manipulation';

/** Call panel at the top of the private conversation: ringing, then tiles and controls. */
export function DmCallPanel({
  call,
  user,
  activeVoiceChannelId,
  voiceParticipants,
  remoteStreams,
  localVideoStream,
  localScreenStream,
  isVideoEnabled,
  isScreenSharing,
  isMuted,
  speakingUsers,
  peerConnStates,
  durationLabel,
  controls,
  stageFocusKey,
  onStageFocus,
  onAccept,
  onDecline,
}: {
  call: DmCallState;
  user: AuthUser | null;
  activeVoiceChannelId: string | undefined;
  voiceParticipants: VoiceParticipant[];
  remoteStreams: Record<string, { videoStream?: MediaStream; screenStream?: MediaStream }>;
  localVideoStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  isMuted: boolean;
  speakingUsers: Set<string>;
  peerConnStates: Record<string, PeerConnState>;
  /** Call duration, already formatted */
  durationLabel: string;
  /** Control console (mic, camera, hang up…) */
  controls: ReactNode;
  /** Tile picked for the stage (null: automatic choice) */
  stageFocusKey: string | null;
  onStageFocus: (key: string | null) => void;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const { t } = useTranslation();
  // Panel collapsed to one row: the conversation keeps its full height (controls at the bottom left)
  const [collapsed, setCollapsed] = useState(false);

  if (call.status === 'ringing') {
    const incoming = call.direction === 'incoming';
    return (
      <div className="border-b border-[#262a39] bg-[#141620] px-4 py-5 shrink-0 flex flex-col items-center gap-3 animate-in fade-in duration-200">
        <div className="relative">
          <span className="absolute inset-0 rounded-full border-2 border-[#00f59b]/60 animate-ping" />
          <CallAvatar person={call.peer} sizeClass="w-20 h-20" active />
        </div>
        <div className="text-center space-y-1">
          <div className="font-mono text-[10px] tracking-widest uppercase text-[#00f59b] animate-pulse">
            {incoming
              ? call.video
                ? t('incomingCallToast.incomingVideoCall')
                : t('incomingCallToast.incomingCall')
              : t('dmCallPanel.callingRinging')}
          </div>
          <div className="font-['Space_Grotesk'] font-bold text-lg text-white uppercase">
            {call.peer.username}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {incoming && (
            <button
              type="button"
              onClick={onAccept}
              className="clip-chamfer flex items-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs tracking-wider uppercase px-5 py-2.5 transition-all cursor-pointer neon-glow"
            >
              {call.video ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
              <span>{t('incomingCallToast.accept')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDecline}
            className="flex items-center gap-2 bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/50 hover:border-rose-600 font-['Space_Grotesk'] font-bold text-xs tracking-wider uppercase px-5 py-2.5 transition-all cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>{incoming ? t('app.decline') : t('dmCallPanel.cancel')}</span>
          </button>
        </div>
      </div>
    );
  }

  // Call answered: tiles (cameras or avatars, screen shares) and controls
  const inThisCall = activeVoiceChannelId === call.channelId;
  const peerParticipant = voiceParticipants.find(
    (p) => p.userId === call.peer.id && p.channelId === call.channelId,
  );
  const peerStreams = remoteStreams[call.peer.id];
  const selfId = user?.id || 'me';
  const tiles: CallTile[] = [
    {
      key: cameraTileKey(selfId),
      kind: 'camera',
      userId: selfId,
      name: user?.username || '',
      avatarUrl: user?.avatarUrl || null,
      isSelf: true,
      stream: localVideoStream,
      videoOn: isVideoEnabled,
      muted: isMuted,
      speaking: speakingUsers.has(selfId),
    },
    {
      key: cameraTileKey(call.peer.id),
      kind: 'camera',
      userId: call.peer.id,
      name: call.peer.username,
      avatarUrl: call.peer.avatarUrl,
      isSelf: false,
      stream: peerStreams?.videoStream || null,
      videoOn: !!peerParticipant?.isVideoEnabled,
      muted: !!peerParticipant?.isMuted,
      speaking: speakingUsers.has(call.peer.id),
      linkState: peerConnStates[call.peer.id],
    },
  ];
  if (peerParticipant?.isScreenSharing) {
    tiles.push({
      key: screenTileKey(call.peer.id),
      kind: 'screen',
      userId: call.peer.id,
      name: call.peer.username,
      avatarUrl: call.peer.avatarUrl,
      isSelf: false,
      stream: peerStreams?.screenStream || null,
      videoOn: true,
    });
  }
  if (isScreenSharing) {
    tiles.push({
      key: screenTileKey(selfId),
      kind: 'screen',
      userId: selfId,
      name: user?.username || '',
      avatarUrl: user?.avatarUrl || null,
      isSelf: true,
      stream: localScreenStream,
      videoOn: true,
    });
  }
  const focus = inThisCall ? resolveStageFocus(tiles, stageFocusKey) : null;

  const header = (
    <div className="flex items-center gap-2 font-mono text-[10px] tracking-widest uppercase shrink-0">
      <span className="flex items-center gap-1.5 text-[#00f59b] flex-1 min-w-0 truncate">
        <span className="w-2 h-2 rounded-full bg-[#00f59b] animate-ping shrink-0" />
        {t('dmCallPanel.privateCall')}
        {call.peer.username}
      </span>
      {inThisCall && <span className="text-[#00f59b]">{durationLabel}</span>}
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-label={collapsed ? t('dmCallPanel.expandTheCall') : t('dmCallPanel.collapseTheCall')}
        className={GHOST_BTN}
      >
        {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
      </button>
    </div>
  );

  if (collapsed) {
    return (
      <div className="border-b border-[#262a39] bg-[#141620] px-3 sm:px-4 py-1.5 shrink-0">
        {header}
      </div>
    );
  }

  // One tile shown large (screen share, or the picked tile): the stage takes most of the height
  if (focus) {
    return (
      <div className="border-b border-[#262a39] bg-[#141620] px-3 sm:px-4 pt-3 pb-2 shrink-0 flex flex-col gap-3 h-[68%] min-h-[300px]">
        {header}
        <CallStage
          tiles={tiles}
          focus={focus}
          onFocus={onStageFocus}
          canReturnToGrid={!tiles.some((tile) => tile.kind === 'screen')}
          controls={controls}
        />
        <div className="flex justify-center shrink-0">{controls}</div>
      </div>
    );
  }

  return (
    <div className="border-b border-[#262a39] bg-[#141620] px-3 sm:px-4 pt-3 pb-2 shrink-0 flex flex-col gap-3 max-h-[60%] overflow-y-auto chat-scrollbar">
      {header}

      <div className="grid grid-cols-2 gap-3">
        {tiles.map((tile) => {
          const speaking = !!tile.speaking;
          return (
            <button
              type="button"
              key={tile.key}
              onClick={() => inThisCall && onStageFocus(tile.key)}
              className={`relative aspect-video max-h-[240px] rounded-sm bg-[#1a1d29] border overflow-hidden flex items-center justify-center transition-all ${
                inThisCall ? 'cursor-pointer hover:border-[#00f59b]/60' : 'cursor-default'
              } ${speaking ? 'border-[#00f59b] shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.2)]' : 'border-[#2c3144]'}`}
            >
              {!tile.isSelf && <PeerLinkBadge state={tile.linkState} position="top-2 left-2" />}
              {tile.videoOn && tile.stream ? (
                <VideoFeed
                  stream={tile.stream}
                  mirrored={tile.isSelf}
                  className="w-full h-full object-cover"
                />
              ) : (
                <CallAvatar
                  person={{ id: tile.userId, username: tile.name, avatarUrl: tile.avatarUrl }}
                  sizeClass="w-14 h-14 sm:w-20 sm:h-20"
                />
              )}
              <div className="absolute bottom-2 left-2 flex items-center gap-1.5 bg-[#000000]/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/10 text-[11px] font-mono text-white">
                {tile.muted ? (
                  <MicOff className="w-3 h-3 text-rose-400" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00f59b]" />
                )}
                <span className="font-['Space_Grotesk'] font-bold uppercase truncate max-w-[110px]">
                  {tile.isSelf ? t('dmCallPanel.you') : tile.name}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex justify-center">{inThisCall && controls}</div>
    </div>
  );
}
