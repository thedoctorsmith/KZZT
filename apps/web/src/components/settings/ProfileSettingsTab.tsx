import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

import { useUsernameCheck } from '../../hooks/useUsernameCheck';
import { fetchWithAuth, getAvatarUrl } from '../../lib/api';
import { AvatarFrame } from '../AvatarFrame';
import { ImageCropModal } from '../ImageCropModal';
import { AlertCircle, Camera, Check, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

/** State of the « Mon Profil » tab, kept by the settings window so it survives a tab switch. */
export function useProfileSettings() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const { toast } = useToast();

  // Profil Form State
  const [username, setUsername] = useState(user?.username || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const usernameCheck = useUsernameCheck(username, {
    excludeUserId: user?.id,
    initialUsername: user?.username,
  });

  useEffect(() => {
    if (user) {
      setUsername(user.username);
      setAvatarUrl(user.avatarUrl || '');
    }
  }, [user]);

  // Avatar upload
  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.warning(
        t('serverIconUpload.selectAValidImageFile'),
        t('profileSettingsTab.avatarInvalidFormat'),
      );
      return;
    }

    // A cropped GIF would lose its animation: it is uploaded as is
    if (file.type === 'image/gif') void uploadAvatar(file);
    else setAvatarCropFile(file);
  };

  const uploadAvatar = async (file: File) => {
    setIsUploadingAvatar(true);
    setProfileError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetchWithAuth(`${API_BASE_URL}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || t('profileSettingsTab.avatarUploadFailed'));
      }

      const data = await res.json();
      setAvatarUrl(data.url);
    } catch (err: any) {
      setProfileError(err.message || t('profileSettingsTab.uploadFailed'));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  // Save the profile changes
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;

    if (!usernameCheck.isValid && username.trim().toLowerCase() !== user?.username?.toLowerCase()) {
      setProfileError(
        usernameCheck.message || t('profileSettingsTab.invalidOrUnavailableUsername'),
      );
      return;
    }

    setIsSavingProfile(true);
    setProfileError(null);
    setProfileSuccess(false);

    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          avatarUrl: avatarUrl.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('profileSettingsTab.couldNotUpdateTheProfile'));
      }

      updateUser(data.user);
      setProfileSuccess(true);
      setTimeout(() => setProfileSuccess(false), 3000);
    } catch (err: any) {
      setProfileError(err.message || t('profileSettingsTab.updateFailed'));
      toast.error(
        err.message || t('profileSettingsTab.updateFailed'),
        t('profileSettingsTab.identityError'),
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  return {
    username,
    setUsername,
    avatarUrl,
    setAvatarUrl,
    isSavingProfile,
    setIsSavingProfile,
    isUploadingAvatar,
    setIsUploadingAvatar,
    avatarCropFile,
    setAvatarCropFile,
    profileSuccess,
    setProfileSuccess,
    profileError,
    setProfileError,
    avatarInputRef,
    usernameCheck,
    handleAvatarFileSelect,
    uploadAvatar,
    handleSaveProfile,
  };
}

/** Settings > Mon Profil. */
export function ProfileSettingsTab({
  profile,
}: {
  profile: ReturnType<typeof useProfileSettings>;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const {
    username,
    setUsername,
    avatarUrl,
    isSavingProfile,
    isUploadingAvatar,
    avatarCropFile,
    setAvatarCropFile,
    profileSuccess,
    profileError,
    avatarInputRef,
    usernameCheck,
    handleAvatarFileSelect,
    uploadAvatar,
    handleSaveProfile,
  } = profile;
  if (!user) return null;

  return (
    <>
      <div className="max-w-xl space-y-6 animate-in fade-in duration-200">
        <div>
          <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
            {t('profileSettingsTab.userProfile')}
          </h2>
        </div>

        {profileError && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{profileError}</span>
          </div>
        )}

        {profileSuccess && (
          <div className="p-3 bg-[#00f59b]/10 border border-[#00f59b]/40 text-[#00f59b] text-xs font-mono flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{t('profileSettingsTab.profileUpdated')}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-5">
          {/* Avatar */}
          <div>
            <label className="block font-mono text-xs uppercase text-[#85899c] mb-2">
              {t('profileSettingsTab.profilePictureAvatar')}
            </label>
            <div className="flex items-center gap-4">
              <div className="relative group">
                <div className="w-16 h-16 rounded border border-[#00f59b]/40 overflow-hidden bg-[#1e2232] flex items-center justify-center shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.15)]">
                  {avatarUrl ? (
                    <img
                      src={getAvatarUrl(avatarUrl)}
                      alt={username}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-['Space_Grotesk'] text-2xl font-bold text-[#00f59b]">
                      {username.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={isUploadingAvatar}
                  className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
                  title={t('profileSettingsTab.changeTheAvatar')}
                >
                  {isUploadingAvatar ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#00f59b]" />
                  ) : (
                    <Camera className="w-5 h-5" />
                  )}
                </button>
              </div>

              <div className="space-y-1.5 flex-1">
                <input
                  type="file"
                  ref={avatarInputRef}
                  onChange={handleAvatarFileSelect}
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                />
                {avatarCropFile && (
                  <ImageCropModal
                    file={avatarCropFile}
                    round
                    onCancel={() => setAvatarCropFile(null)}
                    onConfirm={(cropped) => {
                      setAvatarCropFile(null);
                      void uploadAvatar(cropped);
                    }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={isUploadingAvatar}
                  className="px-3 py-1.5 bg-[#202534] border border-[#2c3144] hover:border-[#00f59b] text-white text-xs font-mono transition cursor-pointer"
                >
                  {isUploadingAvatar
                    ? t('serverIconUpload.uploading')
                    : t('profileSettingsTab.changeTheImage')}
                </button>
                <p className="font-mono text-[10px] text-[#5c6074]">
                  {t('profileSettingsTab.pngJpgGifOrWebp')}
                </p>
              </div>
            </div>
          </div>

          {/* Pseudo & Tag */}
          <div>
            <label className="block font-mono text-xs uppercase text-[#85899c] mb-1.5">
              {t('profileSettingsTab.usernameSystemTag')}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('profileSettingsTab.yourUsername')}
                className="flex-1 bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3 py-2 text-sm text-white font-mono outline-none transition"
                required
                minLength={2}
                maxLength={32}
              />
              <div
                title={t('profileSettingsTab.assignedAutomaticallyByTheSystem')}
                className="px-3 py-2 bg-[#202534] border border-[#2c3144] text-[#7d8196] font-mono text-sm font-bold flex items-center gap-0.5 select-none"
              >
                <span>#</span>
                <span className="text-[#00f59b]">{user?.discriminator || '0001'}</span>
              </div>
            </div>
            {usernameCheck.message && (
              <p
                className={`font-mono text-[11px] mt-1.5 transition-colors ${
                  usernameCheck.status === 'available'
                    ? 'text-[#00f59b]'
                    : usernameCheck.status === 'checking'
                      ? 'text-[#717588]'
                      : 'text-rose-400'
                }`}
              >
                {usernameCheck.message}
              </p>
            )}
          </div>

          {/* Live profile card preview */}
          <div className="pt-2">
            <div className="font-mono text-[10px] text-[#717588] uppercase tracking-wider mb-2">
              {t('profileSettingsTab.previewOfYourMemberCard')}
            </div>
            <div className="p-4 bg-[#141622] border border-[#262a39] relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-[#00f59b]/5 blur-2xl pointer-events-none" />
              <div className="flex items-center gap-3">
                <div className="relative w-12 h-12 shrink-0">
                  <div className="w-full h-full bg-[#1e2232] border border-[#00f59b]/50 overflow-hidden flex items-center justify-center">
                    {avatarUrl ? (
                      <img
                        src={getAvatarUrl(avatarUrl)}
                        alt={username}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-['Space_Grotesk'] text-lg font-bold text-[#00f59b]">
                        {(username || 'U').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <AvatarFrame userId={user.id} square />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-['Space_Grotesk'] font-bold text-base text-white truncate">
                      {username || t('profileSettingsTab.user')}
                    </span>
                    <span className="font-mono text-xs text-[#717588]">
                      #{user.discriminator || '0001'}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-[#555869] truncate">{user.email}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3">
            <button
              type="submit"
              disabled={
                isSavingProfile ||
                !username.trim() ||
                usernameCheck.status === 'error' ||
                usernameCheck.status === 'checking'
              }
              className="clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase px-5 py-2.5 transition-all neon-glow disabled:opacity-40 cursor-pointer flex items-center gap-2"
            >
              {isSavingProfile ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('profileSettingsTab.saving')}</span>
                </>
              ) : (
                <span>{t('profileSettingsTab.saveChanges')}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
