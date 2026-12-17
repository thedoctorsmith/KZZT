import React, { useState, useEffect } from 'react';
import { fetchWithAuth } from '../lib/api';
import type { Channel } from '@kzzt/shared';
import { formatChannelName, SLOWMODE_OPTIONS } from '@kzzt/shared';
import { X, Hash, Volume2, Trash2, Check, Loader2, AlertCircle, Music, Timer } from 'lucide-react';
import { CyberSelect } from './CyberSelect';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const slowmodeLabel = (s: number) =>
  s === 0
    ? i18n.t('channelSettingsModal.off')
    : s < 60
      ? i18n.t('channelSettingsModal.seconds', { count: s })
      : i18n.t('channelSettingsModal.minutes', { count: s / 60 });

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface ChannelSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  channel: Channel;
  serverId: string;
  onChannelUpdated: (updatedChannel: Channel) => void;
  onChannelDeleted: (channelId: string) => void;
  /** Deletion is reserved for the server owner (admins can only edit) */
  canDelete?: boolean;
}

export function ChannelSettingsModal({
  isOpen,
  onClose,
  channel,
  serverId: _serverId,
  onChannelUpdated,
  onChannelDeleted,
  canDelete = false,
}: ChannelSettingsModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(channel.name);
  // A channel's type does not change after creation
  const type = channel.type;
  const [musicEnabled, setMusicEnabled] = useState(Boolean(channel.musicEnabled));
  const [slowmodeSeconds, setSlowmodeSeconds] = useState(channel.slowmodeSeconds ?? 0);
  const [isSaving, setIsSaving] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(channel.name);
      setMusicEnabled(Boolean(channel.musicEnabled));
      setSlowmodeSeconds(channel.slowmodeSeconds ?? 0);
      setConfirmDelete(false);
      setErrorMessage(null);
      setSuccessMessage(null);
      setIsSuccess(false);
      setIsSaving(false);
    }
  }, [channel.id, isOpen]);

  useEffect(() => {
    if (confirmDelete) {
      const timer = setTimeout(() => setConfirmDelete(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [confirmDelete]);

  if (!isOpen) return null;

  const handleNameChange = (val: string) => {
    if (type === 'TEXT') {
      setName(formatChannelName(val));
    } else {
      setName(val);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    const formattedName = type === 'TEXT' ? formatChannelName(trimmed).replace(/-+$/, '') : trimmed;

    if (!formattedName) return;

    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/servers/channels/${channel.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formattedName,
          type,
          musicEnabled: type === 'TEXT' ? musicEnabled : false,
          ...(type === 'TEXT' && { slowmodeSeconds }),
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || t('channelSettingsModal.couldNotUpdateTheChannel'));
      }

      const updated = await res.json();
      setIsSaving(false);
      setIsSuccess(true);
      setSuccessMessage(t('channelSettingsModal.channelUpdated'));
      onChannelUpdated(updated);
      setTimeout(() => {
        onClose();
      }, 550);
    } catch (err: any) {
      setErrorMessage(err.message || t('channelSettingsModal.connectionError'));
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }

    setIsDeleting(true);
    setErrorMessage(null);

    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/servers/channels/${channel.id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || t('channelSettingsModal.couldNotDeleteTheChannel'));
      }

      onChannelDeleted(channel.id);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || t('channelSettingsModal.couldNotDelete'));
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-[#1a1d29] border border-[#2c3144] text-white p-6 shadow-2xl animate-modal-content"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#262a39] pb-4 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 border border-[#00f59b]/40 bg-[#202434] flex items-center justify-center text-[#00f59b]">
              {channel.type === 'TEXT' ? (
                <Hash className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </div>
            <div>
              <span className="font-mono text-[9px] uppercase tracking-wider text-[#00f59b]">
                {t('channelSettingsModal.setupChannel')}
              </span>
              <h2 className="font-['Space_Grotesk'] font-bold text-base tracking-wide uppercase">
                #{channel.name}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[#6d7182] hover:text-white p-1 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div className="mb-4 p-3 border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs font-mono flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="mb-4 p-3 border border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b] text-xs font-mono flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('createChannelModal.channelName')}
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-[#585c6d] font-mono text-sm flex items-center justify-center pointer-events-none">
                {type === 'TEXT' ? '#' : <Volume2 className="w-4 h-4" />}
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder={
                  type === 'TEXT' ? 'general-chat' : t('createChannelModal.generalVoice')
                }
                className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] pl-8 pr-3 py-2 text-sm text-white focus:outline-none transition-colors font-mono"
                maxLength={64}
                required
              />
            </div>
          </div>

          {type === 'TEXT' && (
            <div className="flex items-start justify-between gap-4 p-3 border border-[#2c3144] bg-[#202434]">
              <div className="min-w-0">
                <span className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#9ea1b2] mb-1">
                  <Music className="w-3.5 h-3.5 text-[#00f59b]" />
                  {t('channelSettingsModal.sharedMusic')}
                  {musicEnabled && (
                    <span className="text-[10px] font-mono font-bold bg-[#00f59b]/15 text-[#00f59b] px-1.5 py-0.5 border border-[#00f59b]/30">
                      {t('settings.customization.active')}
                    </span>
                  )}
                </span>
                <p className="text-[10px] text-[#585c6d] font-mono leading-relaxed">
                  {t('channelSettingsModal.membersAddYoutubeLinksTo')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMusicEnabled((v) => !v)}
                aria-pressed={musicEnabled}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                  musicEnabled ? 'bg-[#00f59b]' : 'bg-[#2b3145]'
                }`}
                title={
                  musicEnabled
                    ? t('channelSettingsModal.turnOffMusicInThis')
                    : t('channelSettingsModal.turnOnMusicInThis')
                }
              >
                <div
                  className={`w-4 h-4 rounded-full bg-black absolute top-1 transition-transform ${
                    musicEnabled ? 'left-6' : 'left-1'
                  }`}
                />
              </button>
            </div>
          )}

          {type === 'TEXT' && (
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                {t('channelSettingsModal.slowMode')}
              </label>
              <CyberSelect
                ariaLabel={t('channelSettingsModal.slowModeDelayBetweenTwo')}
                icon={<Timer className="w-4 h-4 text-[#00f59b]" />}
                value={String(slowmodeSeconds)}
                onChange={(v) => setSlowmodeSeconds(Number(v))}
                options={SLOWMODE_OPTIONS.map((s) => ({
                  value: String(s),
                  label: slowmodeLabel(s),
                }))}
              />
              <p className="text-[10px] text-[#585c6d] font-mono mt-1">
                {t('channelSettingsModal.delayBetweenTwoMessagesFrom')}
              </p>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-3 border-t border-[#262a39]">
            {canDelete ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting || isSaving}
                className={`clip-chamfer-sm border font-mono text-xs uppercase px-4 py-2 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                  confirmDelete
                    ? 'border-rose-500 bg-rose-600 text-white animate-pulse shadow-[0_0_15px_rgba(244,63,94,0.4)]'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500 hover:text-white hover:border-rose-500'
                }`}
              >
                {isDeleting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {confirmDelete
                    ? t('channelSettingsModal.confirmDeletion')
                    : t('channelSettingsModal.deleteTheChannel')}
                </span>
              </button>
            ) : (
              <p className="font-mono text-[10px] text-[#717588]">
                {t('channelSettingsModal.onlyTheOwnerCanDelete')}
              </p>
            )}

            <button
              type="submit"
              disabled={isSaving || isDeleting || isSuccess}
              className={`clip-chamfer-sm font-['Space_Grotesk'] font-bold text-xs uppercase px-4 py-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                isSuccess
                  ? 'bg-[#00f59b] text-black shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.6)]'
                  : 'bg-[#00f59b] hover:bg-white text-black neon-glow disabled:opacity-40'
              }`}
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('profileSettingsTab.saving')}</span>
                </>
              ) : isSuccess ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('channelSettingsModal.saved')}</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('skinSettings.save')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
