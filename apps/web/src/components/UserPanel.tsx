import { type Channel } from '@kzzt/shared';
import { useState } from 'react';
import {
  ChevronUp,
  Gamepad2,
  Headphones,
  LogIn,
  Mic,
  MicOff,
  Settings,
  Volume2,
} from 'lucide-react';
import { VoiceDeviceMenu, type VoiceDeviceKind } from './VoiceDeviceMenu';
import { getAvatarUrl } from '../lib/api';
import { isDmCallChannel } from '../lib/dmCall';
import { NetworkGauge } from './NetworkGauge';
import { shortcutHint } from '../lib/shortcuts';
import { Tooltip } from './Tooltip';
import { UserStatusPopover, type UserStatusType } from './UserStatusPopover';
import type { StateSetter } from '../lib/uiTypes';
import { useSteam } from '../context/SteamContext';
import { useAuth } from '../context/AuthContext';
import { AvatarFrame } from './AvatarFrame';
import { useTranslation } from 'react-i18next';

/** Profile bar at the bottom left: status, ping, mic, deafen, settings. */
export function UserPanel({
  activeVoiceChannel,
  isMuted,
  isDeafened,
  toggleMute,
  toggleDeafen,
  myStatus,
  statusExpiresAt,
  handleUpdateMyStatus,
  isUserStatusCardOpen,
  setIsUserStatusCardOpen,
  networkPing,
  setIsAuthModalOpen,
  setIsUserSettingsOpen,
  setUserSettingsInitialTab,
}: {
  activeVoiceChannel: Channel | null;
  isMuted: boolean;
  isDeafened: boolean;
  toggleMute: () => void;
  toggleDeafen: () => void;
  myStatus: UserStatusType;
  statusExpiresAt: number | null;
  handleUpdateMyStatus: (status: UserStatusType, durationMs: number | null) => void;
  isUserStatusCardOpen: boolean;
  setIsUserStatusCardOpen: StateSetter<boolean>;
  networkPing: number | null;
  setIsAuthModalOpen: StateSetter<boolean>;
  setIsUserSettingsOpen: StateSetter<boolean>;
  setUserSettingsInitialTab: StateSetter<
    'profile' | 'voice' | 'customization' | 'steam' | 'account'
  >;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { nowPlaying } = useSteam();
  const myGame = user && myStatus !== 'OFFLINE' ? nowPlaying[user.id] : undefined;
  // Quick mic or headphones menu (arrow separate from the button)
  const [deviceMenu, setDeviceMenu] = useState<VoiceDeviceKind | null>(null);
  // Arrow hovered or menu open: the arrow and its button form a single lit block
  const [arrowHover, setArrowHover] = useState<VoiceDeviceKind | null>(null);
  const isPaired = (kind: VoiceDeviceKind) => deviceMenu === kind || arrowHover === kind;
  const pairedButtonClass = (kind: VoiceDeviceKind, active: boolean) =>
    isPaired(kind) ? `rounded-r-none ${active ? '' : 'bg-[#1a1d2a]'}` : '';
  const menuArrow = (kind: VoiceDeviceKind, label: string) => (
    <button
      type="button"
      data-voice-menu-toggle
      onClick={() => setDeviceMenu((m) => (m === kind ? null : kind))}
      onMouseEnter={() => setArrowHover(kind)}
      onMouseLeave={() => setArrowHover(null)}
      aria-label={label}
      aria-expanded={deviceMenu === kind}
      className={`-ml-1 flex items-center justify-center w-5 h-11 sm:h-auto py-1 border border-transparent rounded transition cursor-pointer touch-manipulation ${
        isPaired(kind) ? 'rounded-l-none bg-[#242838] text-[#d3d5de]' : ''
      } ${deviceMenu === kind ? 'text-[#00f59b]' : 'hover:text-[#00f59b]'}`}
    >
      {/* 14 px box like the neighboring button's icon: same background height */}
      <span className="w-3.5 h-3.5 flex items-center justify-center">
        <ChevronUp
          className={`w-3 h-3 transition-transform ${deviceMenu === kind ? '' : 'rotate-180'}`}
        />
      </span>
    </button>
  );
  return (
    <>
      {/* User profile (bottom bar) */}
      <div
        className={`h-14 bg-[#13151e] border-t border-[#262a39] px-3 py-1 flex items-center justify-between relative ${
          isUserStatusCardOpen || deviceMenu ? 'z-[60]' : 'z-10'
        }`}
      >
        {deviceMenu && (
          <VoiceDeviceMenu
            kind={deviceMenu}
            onClose={() => setDeviceMenu(null)}
            onOpenVoiceSettings={() => {
              setUserSettingsInitialTab('voice');
              setIsUserSettingsOpen(true);
            }}
          />
        )}
        {user && (
          <UserStatusPopover
            isOpen={isUserStatusCardOpen}
            onClose={() => setIsUserStatusCardOpen(false)}
            user={user}
            currentStatus={myStatus}
            statusExpiresAt={statusExpiresAt}
            onStatusChange={handleUpdateMyStatus}
            onOpenEditProfile={() => {
              setUserSettingsInitialTab('profile');
              setIsUserSettingsOpen(true);
            }}
          />
        )}

        {user ? (
          <Tooltip
            position="top"
            content={
              <div className="flex flex-col gap-0.5 py-0.5 text-left">
                <div className="flex items-center gap-1.5">
                  <span className="font-['Space_Grotesk'] font-bold text-white uppercase text-[11px] tracking-wide">
                    {user.username}
                  </span>
                  <span className="text-[#00f59b] font-mono text-[10px] font-semibold">
                    #{user.discriminator || '0001'}
                  </span>
                </div>
                <div className="text-[10px] text-[#7a7d8d] font-mono flex items-center gap-1">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      myStatus === 'ONLINE'
                        ? 'bg-[#00f59b] animate-pulse'
                        : myStatus === 'IDLE'
                          ? 'bg-amber-400'
                          : myStatus === 'DND'
                            ? 'bg-rose-500'
                            : 'border border-[#717588]'
                    }`}
                  />
                  <span>
                    {myStatus === 'ONLINE'
                      ? t('app.online')
                      : myStatus === 'IDLE'
                        ? t('app.idle')
                        : myStatus === 'DND'
                          ? t('app.doNotDisturb')
                          : t('userPanel.invisible')}
                    {t('userPanel.changeStatus')}
                  </span>
                </div>
              </div>
            }
          >
            <div
              onClick={() => setIsUserStatusCardOpen(!isUserStatusCardOpen)}
              className={`flex items-center gap-2 min-w-0 mr-1 flex-1 cursor-pointer group p-1 rounded-sm transition touch-manipulation ${
                isUserStatusCardOpen ? 'bg-[#181c28]' : 'hover:bg-[#12141c]'
              }`}
            >
              <div className="relative shrink-0">
                {user.avatarUrl ? (
                  <img
                    src={getAvatarUrl(user.avatarUrl)}
                    alt={user.username}
                    className="w-8 h-8 object-cover rounded-full border border-[#00f59b]/60"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full border border-[#00f59b]/60 bg-[#1e2232] flex items-center justify-center font-['Space_Grotesk'] font-bold text-xs text-[#00f59b]">
                    {user.username.charAt(0).toUpperCase()}
                  </div>
                )}
                <AvatarFrame userId={user.id} />
                <div
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#13151e] ${
                    myStatus === 'ONLINE'
                      ? 'bg-[#00f59b] shadow-[0_0_6px_#00f59b]'
                      : myStatus === 'IDLE'
                        ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                        : myStatus === 'DND'
                          ? 'bg-rose-500 shadow-[0_0_6px_#f43f5e]'
                          : 'border-2 border-[#717588] bg-[#141622]'
                  }`}
                />
              </div>
              <div className="leading-tight truncate min-w-0 flex-1">
                <p className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase truncate group-hover:text-[#00f59b] transition">
                  {user.username}
                </p>
                {myGame ? (
                  <p
                    className="font-mono text-[9px] text-[#00f59b] truncate flex items-center gap-1 mt-0.5 font-medium"
                    title={t('membersSidebar.playing', { name: myGame.name })}
                  >
                    <Gamepad2 className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{myGame.name}</span>
                  </p>
                ) : activeVoiceChannel ? (
                  <p className="font-mono text-[9px] text-[#00f59b] truncate flex items-center gap-1 mt-0.5 font-medium">
                    <Volume2 className="w-2.5 h-2.5 shrink-0" />
                    <span>
                      {isDmCallChannel(activeVoiceChannel?.id)
                        ? t('userPanel.inAPrivateCall')
                        : t('userPanel.inAVoiceChannel')}
                    </span>
                  </p>
                ) : (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="font-mono text-[10px] text-[#00f59b] font-semibold">
                      #{user.discriminator || '0001'}
                    </span>
                    <NetworkGauge ping={networkPing} status={myStatus} showText={true} />
                  </div>
                )}
              </div>
            </div>
          </Tooltip>
        ) : (
          <button
            onClick={() => setIsAuthModalOpen(true)}
            className="clip-chamfer-sm w-full bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs py-2 uppercase transition-all neon-glow flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{t('userPanel.signIn')}</span>
          </button>
        )}

        {user && (
          <div className="flex items-center gap-1 text-[#7a7d8d] shrink-0">
            {/* Mute the mic (input) */}
            <Tooltip
              position="top"
              content={isMuted ? t('userPanel.unmuteMicrophone') : t('app.muteMicrophone')}
              shortcut={shortcutHint('toggleMute')}
            >
              <button
                onClick={toggleMute}
                className={`flex items-center justify-center gap-0.5 w-11 h-11 sm:w-auto sm:h-auto px-1.5 py-1 rounded transition cursor-pointer touch-manipulation ${pairedButtonClass('input', isMuted)} ${
                  isMuted
                    ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 border border-rose-500/40'
                    : 'hover:text-[#00f59b] hover:bg-[#161822] border border-transparent'
                }`}
              >
                {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
            </Tooltip>
            {menuArrow('input', t('userPanel.microphoneOptions'))}

            {/* Deafen (headphones: cut output AND input) */}
            <Tooltip
              position="top"
              content={isDeafened ? t('userPanel.undeafen') : t('userPanel.deafen')}
              shortcut={shortcutHint('toggleDeafen')}
            >
              <button
                onClick={toggleDeafen}
                className={`flex items-center justify-center gap-0.5 w-11 h-11 sm:w-auto sm:h-auto px-1.5 py-1 rounded transition cursor-pointer relative touch-manipulation ${pairedButtonClass('output', isDeafened)} ${
                  isDeafened
                    ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 border border-rose-500/40'
                    : 'hover:text-[#00f59b] hover:bg-[#161822] border border-transparent'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Headphones className="w-3.5 h-3.5" />
                  {isDeafened && (
                    <span className="absolute w-[18px] h-[1.5px] bg-rose-500 rotate-45 rounded" />
                  )}
                </div>
              </button>
            </Tooltip>
            {menuArrow('output', t('userPanel.headsetOptions'))}

            {/* User settings */}
            <Tooltip
              position="top"
              content={t('shortcuts.userSettings')}
              shortcut={shortcutHint('openSettings')}
            >
              <button
                onClick={() => {
                  setUserSettingsInitialTab('profile');
                  setIsUserSettingsOpen(true);
                }}
                className="w-11 h-11 sm:w-auto sm:h-auto p-1.5 rounded hover:text-[#00f59b] hover:bg-[#161822] border border-transparent transition cursor-pointer flex items-center justify-center touch-manipulation"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          </div>
        )}
      </div>
    </>
  );
}
