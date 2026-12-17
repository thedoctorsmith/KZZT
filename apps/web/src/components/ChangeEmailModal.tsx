import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  MailCheck,
  KeyRound,
  ShieldCheck,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  RefreshCw,
  Mail,
} from 'lucide-react';
import { fetchWithAuth } from '../lib/api';
import CodeInput, { holdCodeCheck } from './CodeInput';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { AuthUser } from '@kzzt/shared';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface ChangeEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser;
}

export function ChangeEmailModal({ isOpen, onClose, currentUser }: ChangeEmailModalProps) {
  const { t } = useTranslation();
  const { updateUser } = useAuth();
  const { toast } = useToast();

  // Current step: 1 = request the code, 2 = enter the code, 3 = new address + password,
  // 4 = enter the code received at the new address (the address is only applied at this step)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 2: 6-character code
  const [code, setCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResending, setIsResending] = useState(false);

  // Step 3: new address + current password
  const [verificationToken, setVerificationToken] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Step 4: code received at the new address
  const [pendingEmail, setPendingEmail] = useState('');
  const [newCode, setNewCode] = useState('');

  // Sending and error states
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeInputRef = useRef<HTMLInputElement>(null);
  const newEmailInputRef = useRef<HTMLInputElement>(null);
  const newCodeInputRef = useRef<HTMLInputElement>(null);

  // Reset the states when the modal opens or closes
  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setCode('');
      setVerificationToken('');
      setNewEmail('');
      setCurrentPassword('');
      setPendingEmail('');
      setNewCode('');
      setError(null);
      setIsLoading(false);
    }
  }, [isOpen]);

  // Autofocus on step change
  useEffect(() => {
    if (!isOpen) return;
    if (step === 2) {
      setTimeout(() => codeInputRef.current?.focus(), 100);
    } else if (step === 3) {
      setTimeout(() => newEmailInputRef.current?.focus(), 100);
    } else if (step === 4) {
      setTimeout(() => newCodeInputRef.current?.focus(), 100);
    }
  }, [step, isOpen]);

  // Countdown before resending the code
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  // Send the 6-character code to the current email
  const handleRequestCode = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/email-change/request-code`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('changeEmail.errors.sendFailed'));
      }
      setResendCooldown(60);
      setStep(2);
    } catch (err: any) {
      setError(err.message || t('changeEmail.errors.sendFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // Resend the code (from step 2)
  const handleResendCode = async () => {
    if (resendCooldown > 0 || isResending) return;
    setError(null);
    setIsResending(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/email-change/request-code`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('changeEmail.errors.resendFailed'));
      }
      toast.success(t('changeEmail.toast.resent'), t('changeEmail.toast.resentTitle'));
      setResendCooldown(60);
    } catch (err: any) {
      setError(err.message || t('changeEmail.errors.resendFailed'));
    } finally {
      setIsResending(false);
    }
  };

  // Check the 6-character code
  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length !== 6) {
      setError(t('changeEmail.errors.codeLength'));
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      await holdCodeCheck();
      const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/email-change/verify-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('changeEmail.errors.codeInvalid'));
      }
      setVerificationToken(data.verificationToken);
      setStep(3);
    } catch (err: any) {
      setError(err.message || t('changeEmail.errors.codeInvalid'));
    } finally {
      setIsLoading(false);
    }
  };

  // Send a code to the new email address (after checking the password)
  const sendNewEmailCode = async (cleanEmail: string) => {
    const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/email-change/request-new-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verificationToken,
        newEmail: cleanEmail,
        currentPassword,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || t('changeEmail.errors.sendNewFailed'));
    }
    return data.pendingEmail as string;
  };

  const handleRequestNewEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setError(t('changeEmail.errors.emailInvalid'));
      return;
    }
    if (cleanEmail === currentUser.email.toLowerCase()) {
      setError(t('changeEmail.errors.sameEmail'));
      return;
    }
    if (!currentPassword) {
      setError(t('changeEmail.errors.passwordRequired'));
      return;
    }

    setError(null);
    setIsLoading(true);
    try {
      const sentTo = await sendNewEmailCode(cleanEmail);
      setPendingEmail(sentTo || cleanEmail);
      setNewCode('');
      setResendCooldown(60);
      setStep(4);
    } catch (err: any) {
      setError(err.message || t('changeEmail.errors.sendNewFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // Resend the code to the new address (from step 4)
  const handleResendNewEmailCode = async () => {
    if (resendCooldown > 0 || isResending) return;
    setError(null);
    setIsResending(true);
    try {
      await sendNewEmailCode(pendingEmail);
      setNewCode('');
      toast.success(
        t('changeEmail.toast.resentTo', { email: pendingEmail }),
        t('changeEmail.toast.resentTitle'),
      );
      setResendCooldown(60);
    } catch (err: any) {
      setError(err.message || t('changeEmail.errors.resendFailed'));
    } finally {
      setIsResending(false);
    }
  };

  // Check the code received at the new address: the change is applied
  const handleVerifyNewEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = newCode.trim().toUpperCase();
    if (cleanCode.length !== 6) {
      setError(t('changeEmail.errors.codeLength'));
      return;
    }

    setError(null);
    setIsLoading(true);
    try {
      await holdCodeCheck();
      const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/email-change/verify-new-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('changeEmail.errors.updateFailed'));
      }

      // Update the user in the global state and the local cache
      if (data.user) {
        updateUser(data.user);
      }

      toast.success(
        t('changeEmail.toast.updated', { email: pendingEmail }),
        t('changeEmail.toast.updatedTitle'),
      );
      onClose();
    } catch (err: any) {
      setError(err.message || t('changeEmail.errors.codeInvalid'));
    } finally {
      setIsLoading(false);
    }
  };

  // Steps 2 and 4: same code entry screen, only the target address changes
  const renderCodeStep = (opts: {
    email: string;
    description: string;
    value: string;
    onChange: (value: string) => void;
    inputRef: React.RefObject<HTMLInputElement | null>;
    onSubmit: (e: React.FormEvent) => void;
    onResend: () => void;
    onBack: () => void;
    submitLabel: string;
    loadingLabel: string;
  }) => (
    <form onSubmit={opts.onSubmit} className="space-y-4">
      <div className="text-center space-y-1.5">
        <div className="w-16 h-16 mx-auto mb-3 bg-[#141622] border-2 border-[#00f59b] shadow-[0_0_25px_rgba(var(--theme-color-rgb,0,245,155),0.35)] flex items-center justify-center clip-chamfer-sm">
          <KeyRound className="w-8 h-8 text-[#00f59b] animate-pulse" />
        </div>
        <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white uppercase tracking-wider">
          {t('changeEmail.enterCode')}
        </h2>
        <p className="font-mono text-xs text-[#a1a4b6] leading-relaxed">
          {t('changeEmail.codeSentTo')}{' '}
          <strong className="text-white font-mono break-all">{opts.email}</strong>.{' '}
          {opts.description}
        </p>
      </div>

      <div>
        <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5 text-center">
          {t('changeEmail.code')}
        </label>
        <CodeInput
          value={opts.value}
          onChange={opts.onChange}
          inputRef={opts.inputRef}
          alphanumeric
        />
      </div>

      <div className="text-center pt-1">
        <button
          type="button"
          onClick={opts.onResend}
          disabled={resendCooldown > 0 || isResending}
          className="text-xs text-[#00f59b] hover:underline font-mono cursor-pointer disabled:opacity-50 disabled:hover:no-underline inline-flex items-center gap-1.5"
        >
          {isResending ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>
            {resendCooldown > 0
              ? t('changeEmail.resendIn', { seconds: resendCooldown })
              : t('changeEmail.resend')}
          </span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
        <button
          type="button"
          onClick={() => {
            setError(null);
            opts.onBack();
          }}
          className="w-full sm:flex-1 clip-chamfer border border-[#2c3144] hover:border-[#3e4560] bg-[#1a1d29] hover:bg-[#222638] text-[#d6d8e2] font-mono text-xs py-2.5 transition cursor-pointer uppercase"
        >
          {t('common.back')}
        </button>
        <button
          type="submit"
          disabled={opts.value.length !== 6 || isLoading}
          className="w-full sm:flex-1 clip-chamfer bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs py-2.5 transition cursor-pointer uppercase shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.35)] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-black" />
              <span>{opts.loadingLabel}</span>
            </>
          ) : (
            <span>{opts.submitLabel}</span>
          )}
        </button>
      </div>
    </form>
  );

  const modalContent = (
    <div
      className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-[#181a24] border border-[#2c3144] p-6 sm:p-7 shadow-[0_25px_70px_rgba(0,0,0,0.85)] animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Green neon top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_12px_#00f59b]" />

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-[#717588] hover:text-white transition p-1 cursor-pointer"
          aria-label={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Error message */}
        {error && (
          <div className="mb-4 flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 1: VERIFY THE CURRENT EMAIL ADDRESS                  */}
        {/* ========================================================= */}
        {step === 1 && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 mx-auto bg-[#141622] border-2 border-[#00f59b] shadow-[0_0_25px_rgba(var(--theme-color-rgb,0,245,155),0.35)] flex items-center justify-center clip-chamfer-sm">
              <MailCheck className="w-8 h-8 text-[#00f59b] animate-pulse" />
            </div>

            <div className="space-y-1.5">
              <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white uppercase tracking-wider">
                {t('changeEmail.step1.title')}
              </h2>
              <p className="font-mono text-xs text-[#a1a4b6] leading-relaxed">
                {t('changeEmail.step1.before')}
                <br />
                <strong className="text-white font-mono break-all">{currentUser.email}</strong>,
                <br />
                {t('changeEmail.step1.after')}
              </p>
            </div>

            <div className="p-3 bg-[#13151f] border border-[#232736] text-[11px] font-mono text-[#717588] text-left leading-relaxed">
              <span className="text-[#00f59b] font-bold">{t('changeEmail.step1.noteTitle')}</span>
              <br />
              {t('changeEmail.step1.note')}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:flex-1 clip-chamfer border border-[#2c3144] hover:border-[#3e4560] bg-[#1a1d29] hover:bg-[#222638] text-[#d6d8e2] font-mono text-xs py-2.5 transition cursor-pointer uppercase"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleRequestCode}
                disabled={isLoading}
                className="w-full sm:flex-1 clip-chamfer bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs py-2.5 transition cursor-pointer uppercase shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.35)] disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-black" />
                    <span>{t('common.sending')}</span>
                  </>
                ) : (
                  <span>{t('changeEmail.sendCode')}</span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 2: ENTER THE 6-CHARACTER CODE                        */}
        {/* ========================================================= */}
        {step === 2 &&
          renderCodeStep({
            email: currentUser.email,
            description: t('changeEmail.step2.description'),
            value: code,
            onChange: setCode,
            inputRef: codeInputRef,
            onSubmit: handleVerifyCode,
            onResend: handleResendCode,
            onBack: () => setStep(1),
            submitLabel: t('common.next'),
            loadingLabel: t('changeEmail.checking'),
          })}

        {/* ========================================================= */}
        {/* STEP 3: NEW EMAIL ADDRESS AND PASSWORD                    */}
        {/* ========================================================= */}
        {step === 3 && (
          <form onSubmit={handleRequestNewEmailCode} className="space-y-4">
            <div className="text-center space-y-1.5">
              <div className="w-16 h-16 mx-auto mb-3 bg-[#141622] border-2 border-[#00f59b] shadow-[0_0_25px_rgba(var(--theme-color-rgb,0,245,155),0.35)] flex items-center justify-center clip-chamfer-sm">
                <ShieldCheck className="w-8 h-8 text-[#00f59b] animate-pulse" />
              </div>
              <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white uppercase tracking-wider">
                {t('changeEmail.step3.title')}
              </h2>
              <p className="font-mono text-xs text-[#a1a4b6] leading-relaxed">
                {t('changeEmail.step3.hint')}
              </p>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                {t('changeEmail.step3.newEmail')} <span className="text-[#00f59b]">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  ref={newEmailInputRef}
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={t('auth.field.emailPlaceholder')}
                  className="w-full bg-[#141622] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-xs text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
                <Mail className="w-4 h-4 text-[#717588] absolute right-3 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                {t('changeEmail.step3.currentPassword')} <span className="text-[#00f59b]">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#141622] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-xs text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                  title={showPassword ? t('common.hide') : t('common.show')}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                className="w-full sm:flex-1 clip-chamfer border border-[#2c3144] hover:border-[#3e4560] bg-[#1a1d29] hover:bg-[#222638] text-[#d6d8e2] font-mono text-xs py-2.5 transition cursor-pointer uppercase"
              >
                {t('common.back')}
              </button>
              <button
                type="submit"
                disabled={!newEmail || !currentPassword || isLoading}
                className="w-full sm:flex-1 clip-chamfer bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs py-2.5 transition cursor-pointer uppercase shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.35)] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-black" />
                    <span>{t('common.sending')}</span>
                  </>
                ) : (
                  <span>{t('changeEmail.sendCode')}</span>
                )}
              </button>
            </div>
          </form>
        )}

        {/* ========================================================= */}
        {/* STEP 4: ENTER THE CODE RECEIVED AT THE NEW ADDRESS        */}
        {/* ========================================================= */}
        {step === 4 &&
          renderCodeStep({
            email: pendingEmail,
            description: t('changeEmail.step4.description'),
            value: newCode,
            onChange: setNewCode,
            inputRef: newCodeInputRef,
            onSubmit: handleVerifyNewEmailCode,
            onResend: handleResendNewEmailCode,
            onBack: () => setStep(3),
            submitLabel: t('common.done'),
            loadingLabel: t('changeEmail.updating'),
          })}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
