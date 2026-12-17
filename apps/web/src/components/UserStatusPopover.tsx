import React, { useState, useEffect, useRef } from 'react';
import type { AuthUser } from '@kzzt/shared';
import { Copy, Check, ChevronRight, Clock, RotateCcw, Shield, Edit3 } from 'lucide-react';
import { getAvatarUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { copyToClipboard } from '../lib/clipboard';
import { AvatarFrame } from './AvatarFrame';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

export type UserStatusType = 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE';

export interface UserStatusPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  user: AuthUser;
  currentStatus: UserStatusType;
  statusExpiresAt: number | null;
  onStatusChange: (status: UserStatusType, durationMs: number | null) => void;
  onOpenEditProfile: () => void;
}

interface DurationOption {
  label: string;
  ms: number | null;
}

const DURATION_OPTIONS: DurationOption[] = [
  {
    get label() {
      return i18n.t('userStatusPopover.for15Minutes');
    },
    ms: 15 * 60 * 1000,
  },
  {
    get label() {
      return i18n.t('userStatusPopover.for1Hour');
    },
    ms: 60 * 60 * 1000,
  },
  {
    get label() {
      return i18n.t('userStatusPopover.for8Hours');
    },
    ms: 8 * 60 * 60 * 1000,
  },
  {
    get label() {
      return i18n.t('userStatusPopover.for24Hours');
    },
    ms: 24 * 60 * 60 * 1000,
  },
  {
    get label() {
      return i18n.t('userStatusPopover.for3Days');
    },
    ms: 3 * 24 * 60 * 60 * 1000,
  },
  {
    get label() {
      return i18n.t('userStatusPopover.forever');
    },
    ms: null,
  },
];

interface StatusConfig {
  key: UserStatusType;
  label: string;
  description: string;
  badge: string;
  hasDuration: boolean;
  dotColor: string;
}

const STATUS_CONFIGS: StatusConfig[] = [
  {
    key: 'ONLINE',
    get label() {
      return i18n.t('app.online');
    },
    get description() {
      return i18n.t('userStatusPopover.activeAndVisibleOnThe');
    },
    get badge() {
      return i18n.t('settings.customization.active');
    },
    hasDuration: false,
    dotColor: 'bg-[#00f59b] shadow-[0_0_8px_#00f59b]',
  },
  {
    key: 'IDLE',
    get label() {
      return i18n.t('app.idle');
    },
    get description() {
      return i18n.t('userStatusPopover.awayForAWhile');
    },
    get badge() {
      return i18n.t('userStatusPopover.away');
    },
    hasDuration: true,
    dotColor: 'bg-amber-400 shadow-[0_0_8px_#fbbf24]',
  },
  {
    key: 'DND',
    get label() {
      return i18n.t('app.doNotDisturb');
    },
    get description() {
      return i18n.t('userStatusPopover.notificationsOff');
    },
    get badge() {
      return i18n.t('userStatusPopover.silent');
    },
    hasDuration: true,
    dotColor: 'bg-rose-500 shadow-[0_0_8px_#f43f5e]',
  },
  {
    key: 'OFFLINE',
    get label() {
      return i18n.t('userPanel.invisible');
    },
    get description() {
      return i18n.t('userStatusPopover.appearOffline');
    },
    get badge() {
      return i18n.t('userStatusPopover.ghost');
    },
    hasDuration: true,
    dotColor: 'border-2 border-[#717588] bg-[#141622]',
  },
];

export function UserStatusPopover({
  isOpen,
  onClose,
  user,
  currentStatus,
  statusExpiresAt,
  onStatusChange,
  onOpenEditProfile,
}: UserStatusPopoverProps) {
  const { t } = useTranslation();
  const [activeSubmenu, setActiveSubmenu] = useState<UserStatusType | null>(null);
  const [hasCopiedId, setHasCopiedId] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { toast } = useToast();

  const clearCloseTimeout = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const scheduleCloseSubmenu = (delay = 250) => {
    clearCloseTimeout();
    closeTimeoutRef.current = setTimeout(() => {
      setActiveSubmenu(null);
    }, delay);
  };

  // Close on outside click and ESC
  useEffect(() => {
    if (!isOpen) {
      clearCloseTimeout();
      setActiveSubmenu(null);
      return;
    }

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearCloseTimeout();
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const userTag = `${user.username}#${user.discriminator || '0001'}`;

  const handleCopyUserId = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyToClipboard(userTag);
    if (ok) {
      setHasCopiedId(true);
      setTimeout(() => setHasCopiedId(false), 2000);
    } else {
      toast.error(t('friendsView.couldNotAccessTheClipboard'), t('friendsView.errorClipboard'));
    }
  };

  const handleSelectStatus = (statusKey: UserStatusType) => {
    if (statusKey === 'ONLINE') {
      onStatusChange('ONLINE', null);
      onClose();
    } else {
      // Always opens: hovering (or touching) has often already opened this panel right before the click
      clearCloseTimeout();
      setActiveSubmenu(statusKey);
    }
  };

  const handleSelectDuration = (statusKey: UserStatusType, durationMs: number | null) => {
    onStatusChange(statusKey, durationMs);
    onClose();
  };

  // Formatted time left
  const getRemainingTimeString = () => {
    if (!statusExpiresAt) return null;
    const remainingMs = statusExpiresAt - Date.now();
    if (remainingMs <= 0) return t('userStatusPopover.expired');
    const mins = Math.ceil(remainingMs / (60 * 1000));
    if (mins < 60) return t('userStatusPopover.inMin', { mins });
    const hours = Math.floor(mins / 60);
    const restMins = mins % 60;
    if (hours < 24)
      return t('userStatusPopover.inH', { hours, v2: restMins > 0 ? ` ${restMins}m` : '' });
    const days = Math.floor(hours / 24);
    return t('userStatusPopover.inD', { days });
  };

  const remainingText = getRemainingTimeString();

  return (
    <div
      ref={popoverRef}
      className="absolute bottom-[62px] left-2 w-[310px] max-w-[calc(100vw-24px)] z-[70] animate-modal-content select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* The bevel (clip-path) is on this block alone: the duration panel on the right is not clipped */}
      <div className="bg-[#141622]/95 backdrop-blur-xl border border-[#2b3044] shadow-[0_20px_50px_rgba(0,0,0,0.85),0_0_25px_rgba(var(--theme-color-rgb,0,245,155),0.08)] overflow-visible clip-chamfer-modal">
        {/* Neon top accent */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent z-10" />

        {/* 1. User profile header card */}
        <div className="p-4 bg-[#11131c] border-b border-[#242838] relative overflow-hidden">
          {/* Subtle background pattern */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#1b2030_1px,transparent_1px),linear-gradient(to_bottom,#1b2030_1px,transparent_1px)] bg-[size:16px_16px] opacity-15 pointer-events-none" />

          <div className="relative flex items-center gap-3">
            {/* Avatar with status badge */}
            <div className="relative shrink-0">
              <div className="w-12 h-12 rounded-full border border-[#00f59b]/50 overflow-hidden bg-[#1e2232] flex items-center justify-center shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.2)]">
                {user.avatarUrl ? (
                  <img
                    src={getAvatarUrl(user.avatarUrl)}
                    alt={user.username}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-['Space_Grotesk'] text-lg font-bold text-[#00f59b]">
                    {user.username.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>

              <AvatarFrame userId={user.id} />

              {/* Current status dot */}
              <div
                className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#11131c] ${
                  STATUS_CONFIGS.find((s) => s.key === currentStatus)?.dotColor || 'bg-[#00f59b]'
                }`}
                title={STATUS_CONFIGS.find((s) => s.key === currentStatus)?.label}
              />
            </div>

            {/* Pseudo, Discriminator & Email */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 leading-tight">
                <span className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate">
                  {user.username}
                </span>
                <span className="text-[#00f59b] font-mono text-xs font-semibold shrink-0">
                  #{user.discriminator || '0001'}
                </span>
              </div>
              <p className="font-mono text-[11px] text-[#787c8f] truncate mt-0.5">{user.email}</p>
              <div className="font-mono text-[9px] text-[#4d5267] uppercase tracking-wider mt-1 flex items-center gap-1">
                <Shield className="w-2.5 h-2.5 text-[#00f59b]/60" />
                <span>NODE // KZZT-{user.id.slice(0, 6)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Quick action buttons */}
        <div className="p-3 space-y-1.5 border-b border-[#242838] bg-[#141622]/60">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenEditProfile();
            }}
            className="clip-chamfer-sm w-full flex items-center justify-between px-3.5 py-2 bg-[#1b1f2e] hover:bg-[#23283c] border border-[#2b3044] hover:border-[#00f59b]/50 text-white font-mono text-xs uppercase tracking-wider transition cursor-pointer group"
          >
            <span className="flex items-center gap-2">
              <Edit3 className="w-3.5 h-3.5 text-[#00f59b]" />
              <span className="group-hover:text-[#00f59b] transition-colors">
                {t('userStatusPopover.editProfile')}
              </span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#5e6277] group-hover:text-white transition-colors" />
          </button>

          <button
            type="button"
            onClick={handleCopyUserId}
            className="clip-chamfer-sm w-full flex items-center justify-between px-3.5 py-2 bg-[#171926] hover:bg-[#1e2233] border border-[#272b3c] hover:border-white/20 text-[#8e92a5] hover:text-white font-mono text-xs uppercase tracking-wider transition cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {hasCopiedId ? (
                <Check className="w-3.5 h-3.5 text-[#00f59b]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#6f7386]" />
              )}
              <span>
                {hasCopiedId ? t('userStatusPopover.idCopied') : t('userStatusPopover.copyTheId')}
              </span>
            </span>
            <span className="text-[10px] text-[#55596e] font-mono">
              #{user.discriminator || '0001'}
            </span>
          </button>
        </div>

        {/* 3. Status picker section */}
        <div
          className="p-3 relative"
          onMouseEnter={clearCloseTimeout}
          onMouseLeave={() => scheduleCloseSubmenu(250)}
        >
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#686c7f] mb-2 px-1">
            <span>{t('userStatusPopover.availability')}</span>
            {statusExpiresAt && (
              <span className="text-[#00f59b] font-semibold flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>{remainingText}</span>
              </span>
            )}
          </div>

          {/* Notice when a temporary status is active */}
          {statusExpiresAt && currentStatus !== 'ONLINE' && (
            <div className="mb-2 p-2 bg-[#00f59b]/10 border border-[#00f59b]/30 rounded text-[11px] font-mono flex items-center justify-between text-[#00f59b] animate-in fade-in">
              {/* Text on two lines if needed, never cut */}
              <span className="flex items-center gap-1.5 min-w-0 leading-snug">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t('userStatusPopover.backOnline')} {remainingText}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onStatusChange('ONLINE', null);
                  onClose();
                }}
                className="ml-2 px-2 py-1 bg-[#00f59b]/15 hover:bg-[#00f59b]/30 text-[#00f59b] transition rounded cursor-pointer shrink-0 font-bold text-[10px] flex items-center gap-1"
                title={t('userStatusPopover.resetToOnlineNow')}
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>{t('userStatusPopover.reset')}</span>
              </button>
            </div>
          )}

          {/* The 4 statuses */}
          <div className="flex flex-col gap-1">
            {STATUS_CONFIGS.map((status) => {
              const isSelected = currentStatus === status.key;
              const isSubmenuOpen = activeSubmenu === status.key;

              return (
                <div
                  key={status.key}
                  className="relative"
                  onMouseEnter={() => {
                    clearCloseTimeout();
                    if (status.hasDuration) {
                      setActiveSubmenu(status.key);
                    } else {
                      scheduleCloseSubmenu(150);
                    }
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectStatus(status.key)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1b2030] border border-[#00f59b]/40 text-white'
                        : 'hover:bg-[#1b1f2e] border border-transparent text-[#9da1b5] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-3 h-3 rounded-full shrink-0 ${status.dotColor}`} />
                      <div className="leading-tight min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-['Space_Grotesk'] text-xs font-bold text-white uppercase">
                            {status.label}
                          </span>
                          {isSelected && (
                            <span className="text-[9px] font-mono text-[#00f59b] bg-[#00f59b]/15 px-1 rounded-xs">
                              {t('settings.customization.active')}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10px] text-[#6d7184] truncate mt-0.5">
                          {status.description}
                        </p>
                      </div>
                    </div>

                    {status.hasDuration && (
                      <ChevronRight
                        className={`w-3.5 h-3.5 text-[#5e6277] transition-colors shrink-0 ${
                          isSubmenuOpen ? 'text-[#00f59b]' : ''
                        }`}
                      />
                    )}
                  </button>

                  {/* Mobile: inline accordion under the clicked item */}
                  {isSubmenuOpen && status.hasDuration && (
                    <div className="block md:hidden mt-1 ml-4 pl-2 border-l-2 border-[#00f59b]/40 space-y-0.5 bg-[#12141d]/90 p-1.5 rounded animate-in fade-in">
                      <div className="text-[9px] font-mono uppercase text-[#717588] px-2 py-0.5">
                        {t('userStatusPopover.pickADuration')}
                      </div>
                      {DURATION_OPTIONS.map((dur) => (
                        <button
                          key={dur.label}
                          type="button"
                          onClick={() => handleSelectDuration(status.key, dur.ms)}
                          className="w-full text-left px-2 py-1 text-xs font-mono text-[#8e92a5] active:text-[#00f59b] active:bg-[#1e2230] rounded flex items-center justify-between touch-manipulation"
                        >
                          <span>{dur.label}</span>
                          <Clock className="w-3 h-3 opacity-40" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Desktop: floating panel on the right, anchored to the bottom of the popover */}
      {activeSubmenu && STATUS_CONFIGS.find((s) => s.key === activeSubmenu)?.hasDuration && (
        <div
          onMouseEnter={clearCloseTimeout}
          onMouseLeave={() => scheduleCloseSubmenu(250)}
          className="hidden md:block absolute left-[calc(100%+6px)] bottom-3 w-52 bg-[#13151f] border border-[#2b3044] p-1.5 shadow-[0_20px_45px_rgba(0,0,0,0.95)] clip-chamfer-modal animate-in fade-in duration-150 z-[80]"
        >
          {/* Invisible bridge over the gap between the status and the duration so hovering never breaks */}
          <div className="absolute -left-3 top-0 bottom-0 w-3 bg-transparent pointer-events-auto" />

          <div className="flex flex-col gap-0.5">
            {DURATION_OPTIONS.map((dur) => (
              <button
                key={dur.label}
                type="button"
                onClick={() => handleSelectDuration(activeSubmenu, dur.ms)}
                className="w-full text-left px-2.5 py-1.5 text-xs font-mono text-[#8e92a5] hover:text-[#00f59b] hover:bg-[#1c202e] rounded transition-colors cursor-pointer flex items-center justify-between group"
              >
                <span>{dur.label}</span>
                <Clock className="w-3 h-3 text-[#5e6277] group-hover:text-[#00f59b] transition-colors" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
