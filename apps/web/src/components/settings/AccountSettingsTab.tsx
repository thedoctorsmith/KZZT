import React, { useState } from 'react';
import type { LegalDocId } from '../../data/legal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { fetchWithAuth } from '../../lib/api';
import { downloadTextFile } from '../../lib/codeDownload';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ChangeEmailModal } from '../ChangeEmailModal';
import { DeleteAccountModal } from '../DeleteAccountModal';
import { DmPrivacySettings } from '../DmPrivacySettings';
import { LegalLinks, LegalModal } from '../LegalDocuments';
import { PasswordStrengthGauge } from '../PasswordStrengthGauge';
import { SessionSettings } from '../SessionSettings';
import { TwoFactorSettings } from '../TwoFactorSettings';
import { openQrScanner } from '../../lib/qrLogin';
import { shortcutHint } from '../../lib/shortcuts';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

/** State of the Account & Security tab, kept by the settings window so it survives a tab switch. */
export function useAccountSettings() {
  const { t } = useTranslation();
  const { user, setStealthKey, revealStealthKey } = useAuth();
  const { toast } = useToast();

  // Email change modal on top
  const [isChangeEmailModalOpen, setIsChangeEmailModalOpen] = useState(false);
  const [isExportingData, setIsExportingData] = useState(false);
  const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] = useState(false);
  const [openLegalDoc, setOpenLegalDoc] = useState<LegalDocId | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordChangeError, setPasswordChangeError] = useState<string | null>(null);
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState<string | null>(null);

  // GDPR export: all of the account's data in a JSON file saved by the user
  const handleExportData = async () => {
    if (isExportingData || !user) return;
    setIsExportingData(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/account/export`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('accountSettingsTab.couldNotGenerateYourData'));
      }
      const date = new Date().toISOString().slice(0, 10);
      const fileName = `kzzt-export-${user.username}-${date}.json`;
      const result = await downloadTextFile(JSON.stringify(data, null, 2), 'json', fileName);
      if (result === 'saved')
        toast.success(
          t('accountSettingsTab.saved', { fileName }),
          t('accountSettingsTab.dataExport'),
        );
      else if (result === 'downloaded')
        toast.success(
          t('accountSettingsTab.savedToYourDownloads', { fileName }),
          t('accountSettingsTab.dataExport'),
        );
      else if (result === 'failed') throw new Error(t('accountSettingsTab.couldNotSaveTheFile'));
    } catch (err: any) {
      toast.error(
        err.message || t('accountSettingsTab.couldNotGenerateYourData'),
        t('accountSettingsTab.dataExportRefused'),
      );
    } finally {
      setIsExportingData(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordChangeError(null);
    setPasswordChangeSuccess(null);

    if (!currentPassword) {
      setPasswordChangeError(t('accountSettingsTab.enterYourCurrentPassword'));
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordChangeError(t('accountSettingsTab.theTwoNewPasswordsDo'));
      return;
    }

    const hasLower = /[a-z]/.test(newPassword);
    const hasUpper = /[A-Z]/.test(newPassword);
    const hasNumber = /[0-9]/.test(newPassword);
    const hasSpecial = /[^a-zA-Z0-9]/.test(newPassword);
    if (newPassword.length < 8 || !hasLower || !hasUpper || !hasNumber || !hasSpecial) {
      setPasswordChangeError(t('accountSettingsTab.theNewPasswordNeedsAt'));
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('accountSettingsTab.couldNotChangeThePassword'));
      }

      setPasswordChangeSuccess(data.message || t('accountSettingsTab.passwordUpdated'));
      toast.success(
        t('accountSettingsTab.yourPasswordWasChanged'),
        t('accountSettingsTab.accountSecurity'),
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: any) {
      setPasswordChangeError(err.message || t('accountSettingsTab.couldNotChangeThePassword2'));
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Stealth scrambling protocol
  const [stealthKeyInput, setStealthKeyInput] = useState('');
  const [accountPasswordForStealth, setAccountPasswordForStealth] = useState('');
  const [showStealthAccountPassword, setShowStealthAccountPassword] = useState(false);
  const [revealedStealthKey, setRevealedStealthKey] = useState<string | null>(null);
  const [isRevealingStealth, setIsRevealingStealth] = useState(false);
  const [isSavingStealth, setIsSavingStealth] = useState(false);
  const [stealthActionError, setStealthActionError] = useState<string | null>(null);
  const [stealthActionSuccess, setStealthActionSuccess] = useState<string | null>(null);
  const [isEditingStealthKey, setIsEditingStealthKey] = useState(false);
  const [showRevealPasswordPrompt, setShowRevealPasswordPrompt] = useState(false);
  const [revealAccountPassword, setRevealAccountPassword] = useState('');
  const [showDisablePrompt, setShowDisablePrompt] = useState(false);
  const [disableAccountPassword, setDisableAccountPassword] = useState('');
  const [copiedStealthKey, setCopiedStealthKey] = useState(false);

  const handleSetStealthKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setStealthActionError(null);
    setStealthActionSuccess(null);

    const trimmed = stealthKeyInput.trim();
    if (!trimmed) {
      setStealthActionError(t('accountSettingsTab.enterASecretDecryptionKey'));
      return;
    }
    if (trimmed.length > 25) {
      setStealthActionError(t('accountSettingsTab.theDecryptionKeyCannotBe'));
      return;
    }
    if (!accountPasswordForStealth) {
      setStealthActionError(t('accountSettingsTab.enterTheCurrentPasswordOf'));
      return;
    }

    setIsSavingStealth(true);
    try {
      const res = await setStealthKey(accountPasswordForStealth, trimmed);
      setStealthActionSuccess(res.message || t('accountSettingsTab.scramblingProtocolSetUp'));
      setStealthKeyInput('');
      setAccountPasswordForStealth('');
      setIsEditingStealthKey(false);
      setRevealedStealthKey(trimmed);
    } catch (err: any) {
      setStealthActionError(err.message || t('accountSettingsTab.couldNotSetUpThe'));
    } finally {
      setIsSavingStealth(false);
    }
  };

  const handleRevealStealthKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setStealthActionError(null);
    if (!revealAccountPassword) {
      setStealthActionError(t('accountSettingsTab.enterYourKzztAccountPassword'));
      return;
    }

    setIsRevealingStealth(true);
    try {
      const plainKey = await revealStealthKey(revealAccountPassword);
      setRevealedStealthKey(plainKey);
      setShowRevealPasswordPrompt(false);
      setRevealAccountPassword('');
    } catch (err: any) {
      setStealthActionError(err.message || t('accountSettingsTab.wrongPassword'));
    } finally {
      setIsRevealingStealth(false);
    }
  };

  const handleDisableStealth = async (e: React.FormEvent) => {
    e.preventDefault();
    setStealthActionError(null);
    if (!disableAccountPassword) {
      setStealthActionError(t('accountSettingsTab.enterYourKzztAccountPassword'));
      return;
    }

    setIsSavingStealth(true);
    try {
      const res = await setStealthKey(disableAccountPassword, null);
      setStealthActionSuccess(res.message || t('accountSettingsTab.scramblingProtocolTurnedOff'));
      setShowDisablePrompt(false);
      setDisableAccountPassword('');
      setRevealedStealthKey(null);
      setIsEditingStealthKey(false);
    } catch (err: any) {
      setStealthActionError(err.message || t('accountSettingsTab.wrongPassword'));
    } finally {
      setIsSavingStealth(false);
    }
  };

  const handleCopyStealthKey = async () => {
    if (!revealedStealthKey) return;
    try {
      await navigator.clipboard.writeText(revealedStealthKey);
      setCopiedStealthKey(true);
      setTimeout(() => setCopiedStealthKey(false), 2000);
    } catch {}
  };

  return {
    isChangeEmailModalOpen,
    setIsChangeEmailModalOpen,
    isExportingData,
    setIsExportingData,
    isDeleteAccountModalOpen,
    setIsDeleteAccountModalOpen,
    openLegalDoc,
    setOpenLegalDoc,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmNewPassword,
    setConfirmNewPassword,
    showCurrentPassword,
    setShowCurrentPassword,
    showNewPassword,
    setShowNewPassword,
    showConfirmNewPassword,
    setShowConfirmNewPassword,
    isChangingPassword,
    setIsChangingPassword,
    passwordChangeError,
    setPasswordChangeError,
    passwordChangeSuccess,
    setPasswordChangeSuccess,
    handleExportData,
    handleChangePassword,
    stealthKeyInput,
    setStealthKeyInput,
    accountPasswordForStealth,
    setAccountPasswordForStealth,
    showStealthAccountPassword,
    setShowStealthAccountPassword,
    revealedStealthKey,
    setRevealedStealthKey,
    isRevealingStealth,
    setIsRevealingStealth,
    isSavingStealth,
    setIsSavingStealth,
    stealthActionError,
    setStealthActionError,
    stealthActionSuccess,
    setStealthActionSuccess,
    isEditingStealthKey,
    setIsEditingStealthKey,
    showRevealPasswordPrompt,
    setShowRevealPasswordPrompt,
    revealAccountPassword,
    setRevealAccountPassword,
    showDisablePrompt,
    setShowDisablePrompt,
    disableAccountPassword,
    setDisableAccountPassword,
    copiedStealthKey,
    setCopiedStealthKey,
    handleSetStealthKey,
    handleRevealStealthKey,
    handleDisableStealth,
    handleCopyStealthKey,
  };
}

/** Settings > Account & Security. */
export function AccountSettingsTab({
  account,
}: {
  account: ReturnType<typeof useAccountSettings>;
}) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const {
    isChangeEmailModalOpen,
    setIsChangeEmailModalOpen,
    isExportingData,
    isDeleteAccountModalOpen,
    setIsDeleteAccountModalOpen,
    openLegalDoc,
    setOpenLegalDoc,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmNewPassword,
    setConfirmNewPassword,
    showCurrentPassword,
    setShowCurrentPassword,
    showNewPassword,
    setShowNewPassword,
    showConfirmNewPassword,
    setShowConfirmNewPassword,
    isChangingPassword,
    passwordChangeError,
    passwordChangeSuccess,
    handleExportData,
    handleChangePassword,
    stealthKeyInput,
    setStealthKeyInput,
    accountPasswordForStealth,
    setAccountPasswordForStealth,
    showStealthAccountPassword,
    setShowStealthAccountPassword,
    revealedStealthKey,
    setRevealedStealthKey,
    isRevealingStealth,
    isSavingStealth,
    stealthActionError,
    setStealthActionError,
    stealthActionSuccess,
    isEditingStealthKey,
    setIsEditingStealthKey,
    showRevealPasswordPrompt,
    setShowRevealPasswordPrompt,
    revealAccountPassword,
    setRevealAccountPassword,
    showDisablePrompt,
    setShowDisablePrompt,
    disableAccountPassword,
    setDisableAccountPassword,
    copiedStealthKey,
    handleSetStealthKey,
    handleRevealStealthKey,
    handleDisableStealth,
    handleCopyStealthKey,
  } = account;
  if (!user) return null;

  return (
    <>
      <div className="max-w-xl space-y-6 animate-in fade-in duration-200">
        <div>
          <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
            {t('userSettingsModal.accountSecurity')}
          </h2>
        </div>

        <div className="space-y-1 font-mono text-xs divide-y divide-[#262a39] border-y border-[#262a39] py-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between py-3 gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <span className="text-[#717588] text-[11px] block uppercase tracking-wider">
                {t('accountSettingsTab.eMailAddress')}
              </span>
              <span className="text-white font-mono break-all font-semibold block text-sm">
                {user.email}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsChangeEmailModalOpen(true)}
              className="self-start sm:self-center px-3 py-1.5 bg-[#1a1d29] hover:bg-[#00f59b] hover:text-black border border-[#2c3144] hover:border-[#00f59b] text-[#00f59b] font-mono text-xs font-bold uppercase transition cursor-pointer clip-chamfer-xs flex items-center gap-1.5 shrink-0 shadow-sm"
              title={t('accountSettingsTab.changeTheEMailAddress')}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{t('accountSettingsTab.change')}</span>
            </button>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between py-3 gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <span className="text-[#717588] text-[11px] block uppercase tracking-wider">
                {t('accountSettingsTab.connectAComputer')}
              </span>
              <span className="text-[#9ea1b2] block">
                {t('accountSettingsTab.scanTheQrCodeShown')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => openQrScanner()}
              className="self-start sm:self-center px-3 py-1.5 bg-[#1a1d29] hover:bg-[#00f59b] hover:text-black border border-[#2c3144] hover:border-[#00f59b] text-[#00f59b] font-mono text-xs font-bold uppercase transition cursor-pointer clip-chamfer-xs flex items-center gap-1.5 shrink-0 shadow-sm"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>{t('accountSettingsTab.scan')}</span>
            </button>
          </div>
        </div>

        {/* PASSWORD CHANGE */}
        <div className="space-y-4 pt-2">
          <div className="flex items-center justify-between border-b border-[#262a39] pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#00f59b]" />
              <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider">
                {t('accountSettingsTab.changeMyPassword')}
              </h3>
            </div>
            <span className="font-mono text-[10px] text-[#00f59b] bg-[#00f59b]/10 border border-[#00f59b]/30 px-2 py-0.5 rounded">
              ARGON2ID
            </span>
          </div>

          {passwordChangeSuccess && (
            <div className="p-3 bg-[#00f59b]/10 border border-[#00f59b]/30 text-[#00f59b] font-mono text-xs flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{passwordChangeSuccess}</span>
            </div>
          )}

          {passwordChangeError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 font-mono text-xs flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{passwordChangeError}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-3.5">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1">
                {t('accountSettingsTab.oldPassword')} <span className="text-[#00f59b]">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type={showCurrentPassword ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2 pr-10 text-xs text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                  title={showCurrentPassword ? t('common.hide') : t('common.show')}
                >
                  {showCurrentPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1">
                {t('accountSettingsTab.newPassword')} <span className="text-[#00f59b]">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2 pr-10 text-xs text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                  title={showNewPassword ? t('common.hide') : t('common.show')}
                >
                  {showNewPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1">
                {t('accountSettingsTab.confirmTheNewPassword')}{' '}
                <span className="text-[#00f59b]">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type={showConfirmNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2 pr-10 text-xs text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmNewPassword(!showConfirmNewPassword)}
                  className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                  title={showConfirmNewPassword ? t('common.hide') : t('common.show')}
                >
                  {showConfirmNewPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <PasswordStrengthGauge
                password={newPassword}
                confirmPassword={confirmNewPassword}
                showConfirmCheck={true}
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isChangingPassword}
                className="px-4 py-2.5 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-50 flex items-center gap-2 neon-glow clip-chamfer-sm"
              >
                {isChangingPassword ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
                    <span>{t('accountSettingsTab.updating')}</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>{t('accountSettingsTab.updateMyPassword')}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* DOUBLE AUTHENTIFICATION */}
        <TwoFactorSettings />

        <SessionSettings />

        <DmPrivacySettings />

        {/* STEALTH SCRAMBLING PROTOCOL */}
        <div className="space-y-4 pt-6 border-t border-[#262a39]">
          <div className="flex items-center justify-between border-b border-[#262a39] pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#00f59b]" />
              <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider">
                {t('accountSettingsTab.stealthScramblingProtocol')}
              </h3>
            </div>
          </div>

          <p className="font-mono text-xs text-[#9ea1b2] leading-relaxed">
            {t('accountSettingsTab.theShortcut')}{' '}
            <kbd className="px-1.5 py-0.5 bg-[#171c28] border border-[#2f3b54] text-[#00f59b] rounded-xs font-mono text-[11px] font-bold">
              {shortcutHint('stealthJam')}
            </kbd>{' '}
            {t('accountSettingsTab.scramblesTheDisplayedConversationYour')}
          </p>

          {stealthActionSuccess && (
            <div className="p-3 bg-[#00f59b]/10 border border-[#00f59b]/30 text-[#00f59b] font-mono text-xs flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{stealthActionSuccess}</span>
            </div>
          )}

          {stealthActionError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 font-mono text-xs flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{stealthActionError}</span>
            </div>
          )}

          {user.hasStealthKey && !isEditingStealthKey ? (
            <div className="space-y-3 bg-[#171c28] border border-[#2f3b54] p-4 rounded-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold text-[#717588] uppercase tracking-wider">
                  {t('accountSettingsTab.decryptionKeyActive')}
                </span>
                <span className="font-mono text-[10px] text-[#00f59b]">
                  {t('accountSettingsTab.aes256Encrypted')}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 bg-[#111622] border border-[#262d3f] p-3 rounded-xs">
                <div className="font-mono text-xs tracking-widest text-[#00f59b] font-bold truncate">
                  {revealedStealthKey ? revealedStealthKey : '••••••••••••••••••••'}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {revealedStealthKey ? (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyStealthKey}
                        className="px-2.5 py-1 bg-[#1a2130] hover:bg-[#252f44] border border-[#2f3b54] text-white font-mono text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                        title={t('accountSettingsTab.copyTheKey')}
                      >
                        {copiedStealthKey ? (
                          <Check className="w-3.5 h-3.5 text-[#00f59b]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedStealthKey
                            ? t('cyberCodeBlock.copied')
                            : t('selfDestructMessage.copy')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRevealedStealthKey(null)}
                        className="px-2.5 py-1 bg-[#1a2130] hover:bg-[#252f44] border border-[#2f3b54] text-[#a0a3b2] hover:text-white font-mono text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                        title={t('accountSettingsTab.hideTheKey')}
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{t('common.hide')}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowRevealPasswordPrompt(true);
                        setStealthActionError(null);
                      }}
                      className="px-2.5 py-1 bg-[#1a2130] hover:bg-[#00f59b] hover:text-black border border-[#2f3b54] hover:border-[#00f59b] text-[#00f59b] font-mono text-[11px] font-bold uppercase flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t('accountSettingsTab.revealTheKey')}</span>
                    </button>
                  )}
                </div>
              </div>

              {showRevealPasswordPrompt && !revealedStealthKey && (
                <form
                  onSubmit={handleRevealStealthKey}
                  className="p-3 bg-[#111622] border border-[#00f59b]/40 space-y-2.5 animate-in fade-in"
                >
                  <p className="font-mono text-[11px] text-[#cfd2de]">
                    {t('accountSettingsTab.enterYourKzztAccountPassword2')}
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      required
                      value={revealAccountPassword}
                      onChange={(e) => setRevealAccountPassword(e.target.value)}
                      placeholder={t('accountSettingsTab.accountPassword')}
                      className="flex-1 bg-[#1a2130] border border-[#2f3b54] focus:border-[#00f59b] px-3 py-1.5 text-xs text-white placeholder-[#585b6a] outline-none font-mono"
                    />
                    <button
                      type="submit"
                      disabled={isRevealingStealth || !revealAccountPassword}
                      className="px-3 py-1.5 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] text-xs font-bold uppercase transition cursor-pointer disabled:opacity-50"
                    >
                      {isRevealingStealth
                        ? t('accountSettingsTab.checking')
                        : t('accountSettingsTab.confirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRevealPasswordPrompt(false);
                        setRevealAccountPassword('');
                      }}
                      className="px-3 py-1.5 bg-[#171c28] text-[#717588] hover:text-white font-mono text-xs transition cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                </form>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingStealthKey(true);
                    setStealthActionError(null);
                  }}
                  className="px-3 py-1.5 bg-[#1f2433] hover:bg-[#2b3347] border border-[#2f3b54] text-white font-mono text-xs transition cursor-pointer"
                >
                  {t('accountSettingsTab.changeTheKey')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDisablePrompt(true);
                    setStealthActionError(null);
                  }}
                  className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 font-mono text-xs transition cursor-pointer"
                >
                  {t('accountSettingsTab.turnOffTheProtocol')}
                </button>
              </div>

              {showDisablePrompt && (
                <form
                  onSubmit={handleDisableStealth}
                  className="p-3 bg-rose-500/5 border border-rose-500/30 space-y-2.5 animate-in fade-in"
                >
                  <p className="font-mono text-[11px] text-rose-300">
                    {t('accountSettingsTab.toTurnOffTheStealth')}
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      required
                      value={disableAccountPassword}
                      onChange={(e) => setDisableAccountPassword(e.target.value)}
                      placeholder={t('accountSettingsTab.accountPassword')}
                      className="flex-1 bg-[#1a2130] border border-rose-500/40 focus:border-rose-400 px-3 py-1.5 text-xs text-white placeholder-[#585b6a] outline-none font-mono"
                    />
                    <button
                      type="submit"
                      disabled={isSavingStealth || !disableAccountPassword}
                      className="px-3 py-1.5 bg-rose-500 hover:bg-rose-400 text-white font-['Space_Grotesk'] text-xs font-bold uppercase transition cursor-pointer disabled:opacity-50"
                    >
                      {isSavingStealth
                        ? t('accountSettingsTab.removing')
                        : t('accountSettingsTab.turnOff')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDisablePrompt(false);
                        setDisableAccountPassword('');
                      }}
                      className="px-3 py-1.5 bg-[#171c28] text-[#717588] hover:text-white font-mono text-xs transition cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleSetStealthKey}
              className="space-y-3.5 bg-[#171c28] border border-[#2f3b54] p-4 rounded-xs"
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2]">
                    {t('accountSettingsTab.secretDecryptionKey')}{' '}
                    <span className="text-[#00f59b]">*</span>
                  </label>
                  <span className="font-mono text-[10px] text-[#717588]">
                    {stealthKeyInput.length} {t('accountSettingsTab.n25CharactersMax')}
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={25}
                  value={stealthKeyInput}
                  onChange={(e) => setStealthKeyInput(e.target.value)}
                  placeholder={t('accountSettingsTab.eGMatrix99Ghost')}
                  className="w-full bg-[#111622] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2 text-xs text-[#00f59b] placeholder-[#585b6a] outline-none transition font-mono tracking-wider focus:ring-1 focus:ring-[#00f59b]"
                />
              </div>

              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1">
                  {t('accountSettingsTab.kzztAccountPasswordSecurityCheck')}{' '}
                  <span className="text-[#00f59b]">*</span>
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showStealthAccountPassword ? 'text' : 'password'}
                    required
                    value={accountPasswordForStealth}
                    onChange={(e) => setAccountPasswordForStealth(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-[#111622] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2 pr-10 text-xs text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStealthAccountPassword(!showStealthAccountPassword)}
                    className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                    title={showStealthAccountPassword ? t('common.hide') : t('common.show')}
                  >
                    {showStealthAccountPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={
                    isSavingStealth || !stealthKeyInput.trim() || !accountPasswordForStealth
                  }
                  className="px-4 py-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-50 flex items-center gap-2 neon-glow clip-chamfer-sm"
                >
                  {isSavingStealth ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
                      <span>{t('accountSettingsTab.saving')}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>
                        {user.hasStealthKey
                          ? t('accountSettingsTab.updateTheKey')
                          : t('accountSettingsTab.turnOnTheProtocol')}
                      </span>
                    </>
                  )}
                </button>
                {isEditingStealthKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingStealthKey(false);
                      setStealthKeyInput('');
                      setAccountPasswordForStealth('');
                      setStealthActionError(null);
                    }}
                    className="px-3.5 py-2 bg-[#171c28] hover:bg-[#202738] border border-[#2f3b54] text-[#a0a3b2] font-mono text-xs transition cursor-pointer"
                  >
                    {t('common.cancel')}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>

        {/* MY DATA (GDPR) */}
        <div className="space-y-4 pt-6 border-t border-[#262a39]">
          <div className="flex items-center justify-between border-b border-[#262a39] pb-3">
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4 text-[#00f59b]" />
              <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider">
                {t('accountSettingsTab.myData')}
              </h3>
            </div>
            <span className="font-mono text-[10px] text-[#00f59b] bg-[#00f59b]/10 border border-[#00f59b]/30 px-2 py-0.5 rounded">
              JSON
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="font-mono text-xs text-[#9ea1b2] leading-relaxed min-w-0 flex-1">
              {t('accountSettingsTab.downloadACopyOfYour')}
            </p>
            <button
              type="button"
              onClick={handleExportData}
              disabled={isExportingData}
              className="self-start sm:self-center px-3 py-1.5 bg-[#1a1d29] hover:bg-[#00f59b] hover:text-black border border-[#2c3144] hover:border-[#00f59b] text-[#00f59b] font-mono text-xs font-bold uppercase transition cursor-pointer clip-chamfer-xs flex items-center gap-1.5 shrink-0 shadow-sm disabled:opacity-50 disabled:pointer-events-none"
              title={t('accountSettingsTab.exportMyData')}
            >
              {isExportingData ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {isExportingData
                  ? t('accountSettingsTab.exporting')
                  : t('accountSettingsTab.export')}
              </span>
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="font-mono text-xs text-[#9ea1b2] leading-relaxed">
              {t('accountSettingsTab.whatKzztDoesWithYour')}
            </p>
            <LegalLinks onOpen={setOpenLegalDoc} className="!justify-start" />
          </div>
        </div>

        {/* ACCOUNT DELETION (GDPR) */}
        <div className="space-y-4 pt-6 border-t border-[#262a39]">
          <div className="flex items-center justify-between border-b border-[#262a39] pb-3">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-400" />
              <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider">
                {t('deleteAccount.title')}
              </h3>
            </div>
            <span className="font-mono text-[10px] text-rose-400 bg-rose-500/10 border border-rose-500/30 px-2 py-0.5 rounded">
              {t('accountSettingsTab.permanent')}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="font-mono text-xs text-[#9ea1b2] leading-relaxed min-w-0 flex-1">
              {t('accountSettingsTab.erasesYourProfilePrivateMessages')}
            </p>
            <button
              type="button"
              onClick={() => setIsDeleteAccountModalOpen(true)}
              className="self-start sm:self-center clip-chamfer-sm bg-rose-500/20 border border-rose-500/50 hover:bg-rose-500 text-rose-300 hover:text-white font-mono text-xs uppercase px-3 py-1.5 transition cursor-pointer flex items-center gap-1.5 shrink-0"
              title={t('deleteAccount.title')}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('messageRow.delete')}</span>
            </button>
          </div>
        </div>

        {/* Phone: sign-out lives here, away from the tabs */}
        <button
          type="button"
          onClick={logout}
          className="md:hidden clip-chamfer-sm w-full flex items-center justify-center gap-2.5 px-4 py-3 text-xs font-mono border border-rose-500/50 bg-rose-500/20 text-rose-300 hover:bg-rose-500 hover:text-white transition cursor-pointer uppercase font-bold"
        >
          <LogOut className="w-4 h-4" />
          <span>{t('userSettingsModal.signOut')}</span>
        </button>
      </div>
      {/* Email address change modal on top */}
      {isChangeEmailModalOpen && user && (
        <ChangeEmailModal
          isOpen={isChangeEmailModalOpen}
          onClose={() => setIsChangeEmailModalOpen(false)}
          currentUser={user}
        />
      )}

      {/* Legal documents */}
      <LegalModal
        isOpen={openLegalDoc !== null}
        initialDoc={openLegalDoc ?? undefined}
        onClose={() => setOpenLegalDoc(null)}
      />

      {/* Permanent account deletion modal */}
      <DeleteAccountModal
        isOpen={isDeleteAccountModalOpen}
        onClose={() => setIsDeleteAccountModalOpen(false)}
      />
    </>
  );
}
