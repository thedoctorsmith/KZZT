import React, { useState, useEffect, useRef, useCallback } from 'react';
import { QrLoginPanel } from './QrLoginPanel';
import { hasPendingQrCode } from '../lib/qrLogin';
import { LEGAL_VERSION, type AuthUser } from '@kzzt/shared';
import { useAuth } from '../context/AuthContext';
import {
  AlertCircle,
  Loader2,
  ArrowRight,
  ShieldCheck,
  Lock,
  Mail,
  MailCheck,
  CheckCircle2,
  KeyRound,
  UserPlus,
  Eye,
  EyeOff,
  Clock,
  Monitor,
} from 'lucide-react';
import { CyberGridBackground } from './CyberGridBackground';
import { TurnstileWidget, useCaptchaSiteKey } from './TurnstileWidget';
import { LegalConsentCheckbox, LegalLinks, LegalModal } from './LegalDocuments';
import type { LegalDocId } from '../data/legal';

// Test accounts created by `pnpm dev:seed` (apps/api/src/scripts/dev-seed.ts): local only
const DEV_QUICK_LOGIN_PASSWORD = 'Kzzt-dev-2026!';
const DEV_QUICK_LOGINS = [
  { username: 'ALICE', email: 'alice@dev.test' },
  { username: 'BOB', email: 'bob@dev.test' },
  { username: 'CHARLIE', email: 'charlie@dev.test' },
];
import { PasswordStrengthGauge } from './PasswordStrengthGauge';
import { useUsernameCheck } from '../hooks/useUsernameCheck';
import { useRegistrationMode } from '../hooks/useRegistrationMode';
import { getErrorMessage, getLastRefreshedUser, refreshAccessToken } from '../lib/api';
import { APP_PATH } from '../lib/navStorage';
import CodeInput, { holdCodeCheck } from './CodeInput';
import { ThemeLogo } from './ThemeLogo';
import { useTranslation } from 'react-i18next';
import { LOCALES, setLocale } from '../i18n';

export function AuthScreen() {
  const { t, i18n } = useTranslation();
  const {
    login,
    register,
    verifyEmail,
    pollVerification,
    setSession,
    resendVerification,
    forgotPassword,
    resetPassword,
    validateInvite,
    completeTwoFactorLogin,
  } = useAuth();

  // View mode: 'login' | 'register' | 'pending-verification' | 'verifying' | 'forgot-password' | 'reset-password'
  // QR code sign-in: large screens only (you do not scan your own phone)
  const [wideScreen, setWideScreen] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setWideScreen(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [pendingQr] = useState(() => hasPendingQrCode());
  const [viewMode, setViewMode] = useState<
    | 'login'
    | 'register'
    | 'pending-verification'
    | 'verifying'
    | 'forgot-password'
    | 'reset-password'
    | 'two-factor'
  >('login');
  // Two-factor authentication: challenge handed over after a correct password, then the authenticator code
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<string | null>(null);
  // 'email': unknown device, the code was sent by e-mail (no authenticator app on the account)
  const [twoFactorMethod, setTwoFactorMethod] = useState<'totp' | 'email'>('totp');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const twoFactorInputRef = useRef<HTMLInputElement>(null);

  const startTwoFactorStep = (challengeToken: string, method: 'totp' | 'email') => {
    setTwoFactorChallenge(challengeToken);
    setTwoFactorMethod(method);
    setTwoFactorCode('');
    setUseRecoveryCode(false);
    setError(null);
    setViewMode('two-factor');
    setTimeout(() => twoFactorInputRef.current?.focus(), 100);
  };

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorChallenge || !twoFactorCode.trim()) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await holdCodeCheck();
      await completeTwoFactorLogin(twoFactorChallenge, twoFactorCode.trim());
    } catch (err: any) {
      const message = getErrorMessage(err, t('auth.errors.wrongCode'));
      setError(message);
      setTwoFactorCode('');
      // Challenge expired or used up: back to the password
      // The API answers in the interface language
      if (/reconnectez-vous|sign in again/i.test(message)) {
        setTwoFactorChallenge(null);
        setPassword('');
        setViewMode('login');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const [email, setEmail] = useState('');
  const [pollToken, setPollToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('kzzt_poll_token') || null;
    } catch {
      return null;
    }
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [inviteDetails, setInviteDetails] = useState<{
    serverName?: string;
    inviterName?: string;
    inviterDiscriminator?: string;
    inviterAvatarUrl?: string | null;
    serverIconUrl?: string | null;
    membersCount?: number;
    isMaster?: boolean;
    type?: 'SERVER' | 'FRIEND';
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Turnstile CAPTCHA (sign-up, forgotten password): siteKey null = disabled on the server
  const captchaSiteKey = useCaptchaSiteKey();
  const registrationMode = useRegistrationMode();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);
  const captchaBlocking =
    captchaSiteKey === undefined || (Boolean(captchaSiteKey) && !captchaToken);
  const resetCaptcha = () => setCaptchaResetSignal((n) => n + 1);
  // Sign-in: the CAPTCHA only shows after too many failures on the account (requested by the API)
  const [loginCaptcha, setLoginCaptcha] = useState(false);
  // Screen change: the widget is recreated, the old token can no longer be used
  useEffect(() => {
    setCaptchaToken(null);
  }, [viewMode]);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const usernameCheck = useUsernameCheck(viewMode === 'register' ? username : '');

  // Acceptance of the terms and privacy policy (sign-up); document opened in a modal
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [openLegalDoc, setOpenLegalDoc] = useState<LegalDocId | null>(null);

  // Account activation animation
  const isActivatingRef = useRef(false);
  const [isActivating, setIsActivating] = useState(false);
  const [activationStatusText, setActivationStatusText] = useState(() =>
    t('auth.activation.step1'),
  );

  const startActivationAnimation = useCallback(
    (targetUser: AuthUser, token: string) => {
      if (isActivatingRef.current) return;
      isActivatingRef.current = true;
      setIsActivating(true);

      try {
        sessionStorage.removeItem('kzzt_poll_token');
        sessionStorage.removeItem('kzzt_pending_email');
        localStorage.removeItem('kzzt_auth_sync_event');
        sessionStorage.setItem('kzzt_show_welcome_modal', 'true');
        localStorage.setItem('kzzt_show_welcome_modal', 'true');
      } catch {}

      setActivationStatusText(t('auth.activation.step1'));

      const t1 = setTimeout(() => {
        setActivationStatusText(t('auth.activation.step2'));
      }, 700);

      const t2 = setTimeout(() => {
        setActivationStatusText(t('auth.activation.step3'));
      }, 1400);

      const t3 = setTimeout(() => {
        setActivationStatusText(
          t('auth.activation.step4', {
            name: String(targetUser.username || '').toUpperCase(),
          }),
        );
      }, 2000);

      const t4 = setTimeout(() => {
        setSession(targetUser, token);
      }, 2500);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        clearTimeout(t4);
      };
    },
    [setSession, t],
  );

  // Read URL parameters (verification token, password reset or invitation code)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token') || params.get('verify');
    const resetTokenParam =
      params.get('resetToken') ||
      params.get('reset_token') ||
      (window.location.pathname.startsWith('/reset-password') ? params.get('token') : null);

    // Invitation code in the URL (either ?invite=... or the /invite/:code path)
    const pathInviteMatch = window.location.pathname.match(/\/invite\/([a-zA-Z0-9_-]+)/);
    const inviteParam =
      params.get('invite') || params.get('code') || (pathInviteMatch ? pathInviteMatch[1] : null);

    // Password reset token
    if (resetTokenParam) {
      setResetToken(resetTokenParam);
      setViewMode('reset-password');
      return;
    }

    // Email confirmation token in the URL
    if (tokenParam) {
      setViewMode('verifying');
      setIsSubmitting(true);
      window.history.replaceState({}, document.title, APP_PATH);

      verifyEmail(tokenParam, false)
        .then((sessionData) => {
          // Show the welcome modal once for this newcomer
          try {
            sessionStorage.setItem('kzzt_show_welcome_modal', 'true');
            localStorage.setItem('kzzt_show_welcome_modal', 'true');
          } catch {}

          // Notify the old tab or the desktop app through BroadcastChannel
          try {
            const channel = new BroadcastChannel('kzzt_auth_sync');
            channel.postMessage({
              type: 'EMAIL_VERIFIED_SUCCESS',
              user: sessionData.user,
              accessToken: sessionData.accessToken,
            });
            setTimeout(() => {
              try {
                channel.close();
              } catch {}
            }, 2000);
          } catch {}

          // Also notify through localStorage (cross-tab, same browser).
          // Neither token nor profile is written there: the other tab gets them through the session cookie.
          try {
            localStorage.setItem(
              'kzzt_auth_sync_event',
              JSON.stringify({
                type: 'EMAIL_VERIFIED_SUCCESS',
                timestamp: Date.now(),
              }),
            );
          } catch {}

          // Enter the app in this tab too (the original tab or the desktop app unlocks on its own)
          startActivationAnimation(sessionData.user, sessionData.accessToken);
        })
        .catch((err: any) => {
          setError(getErrorMessage(err, t('auth.errors.verifyTokenInvalid')));
        })
        .finally(() => {
          setIsSubmitting(false);
        });
      return;
    }

    // Invitation code or link
    if (inviteParam) {
      setInviteCode(inviteParam);
      validateInvite(inviteParam)
        .then((info) => {
          setInviteDetails(info);
          setViewMode('register');
        })
        .catch((err) => {
          setError(
            t('auth.errors.inviteInvalid', {
              reason: getErrorMessage(err, t('auth.errors.inviteUnknown')),
            }),
          );
          setViewMode('login');
        });
    }
  }, []);

  // Live sync for the "Vérification requise" screen
  useEffect(() => {
    if (viewMode !== 'pending-verification') return;

    // Restore the email if it was in the session
    if (!email) {
      try {
        const savedEmail = sessionStorage.getItem('kzzt_pending_email');
        if (savedEmail) setEmail(savedEmail);
      } catch {}
    }

    let isCancelled = false;

    // Listen on BroadcastChannel for an instant unlock
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('kzzt_auth_sync');
      channel.onmessage = (event) => {
        if (isCancelled || isActivatingRef.current) return;
        if (
          event.data?.type === 'EMAIL_VERIFIED_SUCCESS' &&
          event.data.user &&
          event.data.accessToken
        ) {
          startActivationAnimation(event.data.user, event.data.accessToken);
        }
      };
    } catch {}

    // Listen on localStorage (cross-tab, same domain)
    const handleStorage = (event: StorageEvent) => {
      if (isCancelled || isActivatingRef.current) return;
      if (event.key === 'kzzt_auth_sync_event' && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          if (parsed.type === 'EMAIL_VERIFIED_SUCCESS') {
            refreshAccessToken().then((token) => {
              const freshUser = getLastRefreshedUser();
              if (token && freshUser && !isCancelled && !isActivatingRef.current) {
                startActivationAnimation(freshUser, token);
              }
            });
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);

    // Background polling (in case the confirmation happens in the desktop app, on a phone or in another browser)
    const interval = setInterval(async () => {
      if (isCancelled || isActivatingRef.current) return;
      const currentEmail = email || sessionStorage.getItem('kzzt_pending_email');
      const currentPollToken = pollToken || sessionStorage.getItem('kzzt_poll_token');
      if (!currentEmail || !currentPollToken) return;

      const res = await pollVerification(currentEmail, currentPollToken);
      if (res.verified && res.user && res.accessToken && !isCancelled && !isActivatingRef.current) {
        startActivationAnimation(res.user, res.accessToken);
      }
    }, 2000);

    return () => {
      isCancelled = true;
      clearInterval(interval);
      window.removeEventListener('storage', handleStorage);
      if (channel) {
        try {
          channel.close();
        } catch {}
      }
    };
  }, [viewMode, email, pollToken, pollVerification, startActivationAnimation]);

  // Countdown to prevent resend spam
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      if (viewMode === 'login') {
        try {
          sessionStorage.removeItem('kzzt_pending_invite');
        } catch {}
        window.history.replaceState({}, document.title, APP_PATH);
        const result = await login({
          email,
          password,
          captchaToken: loginCaptcha ? (captchaToken ?? undefined) : undefined,
        });
        if (result?.twoFactorRequired) {
          startTwoFactorStep(result.challengeToken, result.method);
        }
      } else if (viewMode === 'register') {
        if (!usernameCheck.isValid) {
          setError(usernameCheck.message || t('auth.errors.usernameInvalid'));
          setIsSubmitting(false);
          return;
        }
        if (password !== confirmPassword) {
          setError(t('auth.errors.passwordMismatch'));
          setIsSubmitting(false);
          return;
        }
        const hasLower = /[a-z]/.test(password);
        const hasUpper = /[A-Z]/.test(password);
        const hasNumber = /[0-9]/.test(password);
        const hasSpecial = /[^a-zA-Z0-9]/.test(password);
        if (password.length < 8 || !hasLower || !hasUpper || !hasNumber || !hasSpecial) {
          setError(t('auth.errors.passwordRules'));
          setIsSubmitting(false);
          return;
        }
        if (!legalAccepted) {
          setError(t('auth.errors.legalRequired'));
          setIsSubmitting(false);
          return;
        }
        const result = await register({
          email,
          username,
          password,
          inviteCode,
          captchaToken: captchaToken ?? undefined,
          acceptedLegalVersion: LEGAL_VERSION,
        });
        if (result.pollToken) {
          setPollToken(result.pollToken);
          try {
            sessionStorage.setItem('kzzt_poll_token', result.pollToken);
            sessionStorage.setItem('kzzt_pending_email', email);
          } catch {}
        }
        setSuccessMessage(result.message);
        setViewMode('pending-verification');
      }
    } catch (err: any) {
      setError(getErrorMessage(err, t('auth.errors.generic')));
      if (viewMode === 'login' && err?.code === 'CAPTCHA_REQUIRED') setLoginCaptcha(true);
      // A CAPTCHA token works only once: new check before the next attempt
      if (viewMode === 'register' || loginCaptcha) resetCaptcha();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendEmail = async () => {
    if (!email) {
      setError(t('auth.errors.emailRequired'));
      return;
    }
    setError(null);
    setIsResending(true);
    try {
      const res = await resendVerification(email);
      if (res.pollToken) {
        setPollToken(res.pollToken);
        try {
          sessionStorage.setItem('kzzt_poll_token', res.pollToken);
        } catch {}
      }
      setSuccessMessage(res.message);
      setResendCooldown(60); // 60-second wait
    } catch (err: any) {
      setError(getErrorMessage(err, t('auth.errors.resendFailed')));
    } finally {
      setIsResending(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const res = await forgotPassword(email, captchaToken);
      setSuccessMessage(res.message);
      // Same delay as resending the confirmation email: each request replaces the previous link
      setResendCooldown(60);
    } catch (err: any) {
      setError(getErrorMessage(err, t('auth.errors.requestFailed')));
    } finally {
      resetCaptcha();
      setIsSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken) {
      setError(t('auth.errors.resetTokenMissing'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('auth.errors.passwordMismatch'));
      return;
    }
    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^a-zA-Z0-9]/.test(password);
    if (password.length < 8 || !hasLower || !hasUpper || !hasNumber || !hasSpecial) {
      setError(t('auth.errors.passwordRules'));
      return;
    }
    setError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const res = await resetPassword(resetToken, password);
      setSuccessMessage(res.message);
      setPassword('');
      setConfirmPassword('');
      window.history.replaceState({}, document.title, APP_PATH);
      // Button locked until the sign-in screen: the link only works once
      setTimeout(() => {
        setViewMode('login');
        setIsSubmitting(false);
      }, 1500);
    } catch (err: any) {
      setError(getErrorMessage(err, t('auth.errors.resetFailed')));
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#141620] flex items-center justify-center p-4 sm:p-6 relative overflow-x-hidden select-none">
      {/* Account activation animation */}
      {isActivating && (
        <div className="fixed inset-0 z-[9999] bg-[#090b10] flex flex-col items-center justify-center select-none animate-in fade-in duration-300">
          {/* Background grid */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#161a26_1px,transparent_1px),linear-gradient(to_bottom,#161a26_1px,transparent_1px)] bg-[size:24px_24px] opacity-25 pointer-events-none" />

          <div className="relative z-10 flex flex-col items-center max-w-sm px-6 text-center space-y-4">
            {/* Neon logo */}
            <div className="w-14 h-14 bg-[#141622] border-2 border-[#00f59b] shadow-[0_0_30px_rgba(var(--theme-color-rgb,0,245,155),0.4)] flex items-center justify-center clip-chamfer-sm">
              <CheckCircle2 className="w-7 h-7 text-[#00f59b] animate-pulse" />
            </div>

            <div className="space-y-1">
              <h2 className="font-['Space_Grotesk'] font-bold text-base sm:text-lg uppercase tracking-wider text-white">
                {t('auth.activation.title')}
              </h2>
              <p className="font-mono text-xs text-[#00f59b] tracking-widest uppercase">
                {t('auth.activation.subtitle')}
              </p>
            </div>

            {/* Smooth progress bar */}
            <div className="w-64 h-1.5 bg-[#181c28] border border-[#2b3145] overflow-hidden relative">
              <div className="h-full bg-gradient-to-r from-[#00f59b]/60 via-[#00f59b] to-[#00f59b] shadow-[0_0_12px_#00f59b] animate-update-bar" />
            </div>

            <span className="font-mono text-[10px] text-[#00f59b] tracking-wider uppercase animate-pulse">
              {activationStatusText}
            </span>
          </div>
        </div>
      )}

      {/* Animated background grid reacting to the squares */}
      <CyberGridBackground />

      {/* Halos lumineux subtils */}
      <div className="absolute top-1/4 -left-32 w-96 h-96 bg-[#00f59b]/5 rounded-full blur-[128px] pointer-events-none z-0" />
      <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-[#00f59b]/5 rounded-full blur-[128px] pointer-events-none z-0" />

      {/* Central authentication card */}
      <div
        className={`relative w-full ${viewMode === 'register' ? 'max-w-2xl' : viewMode === 'login' && wideScreen ? 'max-w-3xl' : 'max-w-md'} max-h-[calc(100dvh-2.5rem)] sm:max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain my-auto bg-[#1a1d29] border border-[#2c3144] p-6 sm:p-10 pt-8 sm:pt-10 shadow-[0_20px_60px_rgba(0,0,0,0.6)] z-10 animate-modal-content transition-all duration-300`}
      >
        {/* Green neon accent at the top */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b] z-20" />

        {/* Header Branding */}
        <div className="mb-7">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 p-1.5 border border-[#00f59b]/50 bg-[#00f59b]/10 flex items-center justify-center shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.25)]">
                <ThemeLogo className="w-full h-full object-contain" />
              </div>
              <div className="flex flex-col">
                <span className="font-['Space_Grotesk'] font-bold text-2xl tracking-wider text-white leading-none">
                  KZZT<span className="text-[#00f59b]">&gt;&gt;</span>
                </span>
                <span className="font-mono text-[9px] text-[#00f59b] tracking-widest uppercase mt-0.5">
                  PRIVATE FREQUENCY
                </span>
              </div>
            </div>
            <span className="font-mono text-[10px] text-[#00f59b] border border-[#00f59b]/30 px-2 py-0.5 tracking-wider uppercase bg-[#00f59b]/5">
              GATE v2.0
            </span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase">
            {viewMode === 'login' && t('auth.title.login')}
            {viewMode === 'register' && t('auth.title.register')}
            {viewMode === 'pending-verification' && t('auth.title.pending')}
            {viewMode === 'verifying' && t('auth.title.verifying')}
            {viewMode === 'forgot-password' && t('auth.title.forgot')}
            {viewMode === 'reset-password' && t('auth.title.reset')}
            {viewMode === 'two-factor' &&
              (twoFactorMethod === 'email' ? t('auth.title.newDevice') : t('auth.title.twoFactor'))}
          </h1>
          <p className="text-[#717588] text-xs mt-1.5 font-mono">
            {viewMode === 'login' && t('auth.subtitle.login')}
            {viewMode === 'register' &&
              (inviteDetails ? t('auth.subtitle.registerInvite') : t('auth.subtitle.register'))}
            {viewMode === 'pending-verification' && t('auth.subtitle.pending')}
            {viewMode === 'verifying' && t('auth.subtitle.verifying')}
            {viewMode === 'forgot-password' && t('auth.subtitle.forgot')}
            {viewMode === 'reset-password' && t('auth.subtitle.reset')}
            {viewMode === 'two-factor' &&
              (twoFactorMethod === 'email'
                ? t('auth.subtitle.newDevice')
                : t('auth.subtitle.twoFactor'))}
          </p>
        </div>

        {/* A computer's QR code read on this phone: approval opens once signed in */}
        {viewMode === 'login' && pendingQr && (
          <div className="mb-5 bg-[#00f59b]/10 border border-[#00f59b]/30 p-3.5 text-xs font-mono flex items-start gap-2.5 animate-in fade-in">
            <Monitor className="w-4 h-4 shrink-0 text-[#00f59b] mt-0.5" />
            <span className="text-[#c4c7d4] leading-relaxed">
              <span className="text-[#00f59b] font-bold uppercase">
                {t('auth.qrPending.title')}
              </span>{' '}
              {t('auth.qrPending.body')}
            </span>
          </div>
        )}

        {/* Recognized invitation banner (sign-up mode) */}
        {viewMode === 'register' && inviteDetails && (
          <div className="mb-5 bg-[#00f59b]/10 border border-[#00f59b]/30 p-3.5 text-xs font-mono animate-in fade-in">
            <div className="flex items-center justify-between text-[#00f59b] font-bold uppercase text-[11px]">
              <div className="flex items-center gap-1.5">
                {inviteDetails.type === 'FRIEND' ? (
                  <UserPlus className="w-3.5 h-3.5" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>
                  {inviteDetails.type === 'FRIEND'
                    ? t('auth.invite.friendValid')
                    : t('auth.invite.serverValid')}
                </span>
              </div>
              <span className="flex items-center gap-1 text-[10px] text-[#00f59b]/80">
                <Clock className="w-3 h-3" />
                {inviteDetails.type === 'FRIEND'
                  ? t('auth.invite.direct')
                  : t('auth.invite.valid24h')}
              </span>
            </div>

            <div className="text-[#d1d5db] mt-2 flex items-center gap-3">
              {inviteDetails.serverIconUrl ? (
                <img
                  src={inviteDetails.serverIconUrl}
                  alt="Avatar"
                  className="w-8 h-8 rounded-none border border-[#00f59b]/40 object-cover shrink-0"
                />
              ) : (
                <div className="w-8 h-8 bg-[#00f59b]/20 border border-[#00f59b]/40 flex items-center justify-center font-bold text-[#00f59b] text-xs shrink-0">
                  {(inviteDetails.inviterName || inviteDetails.serverName || 'G')
                    .charAt(0)
                    .toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="font-bold text-white text-xs truncate">
                  {inviteDetails.type === 'FRIEND'
                    ? `@${inviteDetails.inviterName || t('auth.invite.aFriend')}`
                    : inviteDetails.serverName}
                </p>
                <p className="text-[11px] text-[#8c90a4] truncate">
                  {inviteDetails.type === 'FRIEND'
                    ? t('auth.invite.friendHint')
                    : t('auth.invite.members', { count: inviteDetails.membersCount || 1 })}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mb-5 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 animate-in fade-in">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-mono">{error}</span>
            </div>
            {/* If the error mentions email confirmation */}
            {error.toLowerCase().includes('confirm') && (
              <div className="mt-2.5 pt-2 border-t border-rose-500/20 flex justify-end">
                <button
                  type="button"
                  onClick={handleResendEmail}
                  disabled={isResending || resendCooldown > 0}
                  className="text-xs text-[#00f59b] hover:underline font-mono font-bold cursor-pointer disabled:opacity-50"
                >
                  {resendCooldown > 0
                    ? t('auth.resend.wait', { seconds: resendCooldown })
                    : isResending
                      ? t('auth.resend.sending')
                      : t('auth.resend.link')}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Success message */}
        {successMessage && (
          <div className="mb-5 flex items-center gap-2.5 border border-[#00f59b]/30 bg-[#00f59b]/10 p-3 text-xs text-[#00f59b] animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-mono">{successMessage}</span>
          </div>
        )}

        {/* WAITING FOR EMAIL VERIFICATION */}
        {viewMode === 'pending-verification' && (
          <div className="space-y-5 animate-in fade-in">
            <div className="border border-[#2c3144] bg-[#151722] p-5 text-center">
              <div className="w-12 h-12 mx-auto mb-3 bg-[#00f59b]/10 border border-[#00f59b]/30 flex items-center justify-center">
                <MailCheck className="w-6 h-6 text-[#00f59b]" />
              </div>
              <h2 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                {t('auth.pending.checkInbox')}
              </h2>
              <p className="text-xs text-[#a1a4b6] mt-2 font-mono leading-relaxed">
                {t('auth.pending.sentTo')}
                <br />
                <strong className="text-white text-xs">{email}</strong>
              </p>
              <p className="text-[11px] text-[#585c6d] mt-3 font-mono">
                {t('auth.pending.clickLink')}
              </p>

              {/* Realtime sync indicator */}
              <div className="mt-4 pt-3 border-t border-[#262a39] flex items-center justify-center gap-2 text-[10px] font-mono text-[#00f59b]">
                <span className="w-2 h-2 bg-[#00f59b] animate-ping" />
                <span>{t('auth.pending.liveSync')}</span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleResendEmail}
                disabled={isResending || resendCooldown > 0}
                className="w-full clip-chamfer flex items-center justify-center gap-2 border border-[#00f59b]/40 hover:border-[#00f59b] bg-[#00f59b]/10 hover:bg-[#00f59b]/20 text-[#00f59b] font-mono font-bold text-xs tracking-wider uppercase py-3 transition cursor-pointer disabled:opacity-50"
              >
                {isResending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mail className="w-4 h-4" />
                )}
                <span>
                  {resendCooldown > 0
                    ? t('auth.pending.waitResend', { seconds: resendCooldown })
                    : t('auth.pending.resend')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSuccessMessage(null);
                  window.history.replaceState({}, document.title, APP_PATH);
                  setViewMode('login');
                }}
                className="w-full text-center text-[#717588] hover:text-white font-mono text-xs py-2 transition cursor-pointer"
              >
                {'< '}
                {t('auth.backToLogin')}
              </button>
            </div>
          </div>
        )}

        {/* TOKEN VALIDATION IN PROGRESS */}
        {viewMode === 'verifying' && (
          <div className="py-6 text-center space-y-4 animate-in fade-in">
            {isSubmitting ? (
              <>
                <Loader2 className="w-10 h-10 animate-spin text-[#00f59b] mx-auto" />
                <p className="font-mono text-xs text-[#a1a4b6] tracking-wider uppercase">
                  {t('auth.verifying')}
                </p>
              </>
            ) : error ? (
              <div className="space-y-4">
                <div className="border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono">
                  {error}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    window.history.replaceState({}, document.title, APP_PATH);
                    setViewMode('login');
                  }}
                  className="clip-chamfer px-6 py-2.5 bg-[#00f59b] hover:bg-white text-black font-mono font-bold text-xs uppercase cursor-pointer transition"
                >
                  {'> '}
                  {t('auth.backToLogin')}
                </button>
              </div>
            ) : null}
          </div>
        )}

        {/* MAIN VIEW: SIGN-IN OR SIGN-UP FORM */}
        {(viewMode === 'login' || viewMode === 'register') && (
          <div className={viewMode === 'login' && wideScreen ? 'flex items-start gap-8' : ''}>
            <form onSubmit={handleSubmit} className="space-y-4 flex-1 min-w-0">
              {viewMode === 'register' ? (
                <>
                  {/* Row 1: username and email address */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                        {t('auth.field.username')} <span className="text-[#00f59b]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={t('auth.field.usernamePlaceholder')}
                        className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                      />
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

                    <div>
                      <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                        {t('auth.field.email')} <span className="text-[#00f59b]">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={t('auth.field.emailPlaceholder')}
                        className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                      />
                    </div>
                  </div>

                  {/* Row 2: password and confirmation */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                        {t('auth.field.password')} <span className="text-[#00f59b]">*</span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                          title={
                            showPassword
                              ? t('auth.field.hidePassword')
                              : t('auth.field.showPassword')
                          }
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                        {t('auth.field.confirmPassword')} <span className="text-[#00f59b]">*</span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                          title={
                            showConfirmPassword
                              ? t('auth.field.hidePassword')
                              : t('auth.field.showPassword')
                          }
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <PasswordStrengthGauge
                    password={password}
                    confirmPassword={confirmPassword}
                    showConfirmCheck={true}
                  />
                </>
              ) : (
                // Mode LOGIN classique
                <>
                  <div>
                    <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                      {t('auth.field.email')} <span className="text-[#00f59b]">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t('auth.field.emailPlaceholder')}
                      className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2]">
                        {t('auth.field.password')} <span className="text-[#00f59b]">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setSuccessMessage(null);
                          setViewMode('forgot-password');
                        }}
                        className="text-[11px] font-mono text-[#00f59b] hover:underline cursor-pointer"
                      >
                        {t('auth.forgotLink')}
                      </button>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                        title={
                          showPassword ? t('auth.field.hidePassword') : t('auth.field.showPassword')
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {viewMode === 'register' && (
                <LegalConsentCheckbox
                  checked={legalAccepted}
                  onChange={setLegalAccepted}
                  onOpen={setOpenLegalDoc}
                />
              )}

              {(viewMode === 'register' || (viewMode === 'login' && loginCaptcha)) &&
                captchaSiteKey && (
                  <TurnstileWidget
                    siteKey={captchaSiteKey}
                    onToken={setCaptchaToken}
                    resetSignal={captchaResetSignal}
                  />
                )}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (viewMode === 'login' && loginCaptcha && captchaBlocking) ||
                    (viewMode === 'register' &&
                      (!usernameCheck.isValid ||
                        usernameCheck.status === 'checking' ||
                        captchaBlocking ||
                        !legalAccepted))
                  }
                  className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3.5 transition-all duration-200 cursor-pointer disabled:opacity-50 neon-glow"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-black" />
                  ) : viewMode === 'login' ? (
                    <>
                      <span>&gt; {t('auth.submit.login')}</span>
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                    </>
                  ) : (
                    <>
                      <span>&gt; {t('auth.submit.register')}</span>
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                    </>
                  )}
                </button>
              </div>
            </form>
            {viewMode === 'login' && wideScreen && (
              <div className="w-[212px] shrink-0 self-stretch border-l border-[#262a39] pl-8">
                <QrLoginPanel />
              </div>
            )}
          </div>
        )}

        {/* TWO-FACTOR VIEW (after a correct password) */}
        {viewMode === 'two-factor' && (
          <form onSubmit={handleTwoFactorSubmit} className="space-y-4 animate-in fade-in">
            <div className="flex items-start gap-3 p-3 bg-[#13151f] border border-[#262a39]">
              <ShieldCheck className="w-5 h-5 text-[#00f59b] shrink-0 mt-0.5" />
              <p className="text-xs text-[#a1a4b6] font-mono leading-relaxed">
                {twoFactorMethod === 'email'
                  ? t('auth.twoFactor.emailHint')
                  : t('auth.twoFactor.totpHint')}
              </p>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                {t('auth.twoFactor.code')} <span className="text-[#00f59b]">*</span>
              </label>
              {useRecoveryCode ? (
                <input
                  ref={twoFactorInputRef}
                  type="text"
                  required
                  maxLength={12}
                  value={twoFactorCode}
                  onChange={(e) =>
                    setTwoFactorCode(e.target.value.toUpperCase().replace(/[^0-9A-Z-]/g, ''))
                  }
                  placeholder="ABCD-EFGH"
                  className="w-full text-center bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-3 text-xl font-mono font-bold tracking-[0.3em] text-[#00f59b] placeholder-[#3f4354] placeholder:text-sm placeholder:tracking-normal outline-none transition focus:ring-1 focus:ring-[#00f59b]"
                  spellCheck={false}
                />
              ) : (
                <CodeInput
                  value={twoFactorCode}
                  onChange={setTwoFactorCode}
                  inputRef={twoFactorInputRef}
                />
              )}
              {twoFactorMethod === 'totp' && (
                <button
                  type="button"
                  onClick={() => {
                    setUseRecoveryCode((v) => !v);
                    setTwoFactorCode('');
                    setTimeout(() => twoFactorInputRef.current?.focus(), 0);
                  }}
                  className="block mx-auto mt-2 text-[#717588] hover:text-white font-mono text-xs transition cursor-pointer"
                >
                  {useRecoveryCode ? t('auth.twoFactor.useTotp') : t('auth.twoFactor.useRecovery')}
                </button>
              )}
            </div>

            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="submit"
                disabled={isSubmitting || twoFactorCode.trim().length < 6}
                className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3.5 transition-all duration-200 cursor-pointer disabled:opacity-50 neon-glow"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-black" />
                ) : (
                  <>
                    <span>&gt; {t('auth.twoFactor.submit')}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setTwoFactorChallenge(null);
                  setPassword('');
                  setViewMode('login');
                }}
                className="w-full text-center text-[#717588] hover:text-white font-mono text-xs py-2 transition cursor-pointer"
              >
                {'< '}
                {t('auth.backToLogin')}
              </button>
            </div>
          </form>
        )}

        {/* Quick sign-in to the test accounts (development only, stripped from the production build) */}
        {import.meta.env.DEV && viewMode === 'login' && (
          <div className="mt-5 pt-4 border-t border-dashed border-[#2c3144] space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
              // QUICK SIGN-IN (DEV) — accounts created by pnpm dev:seed
            </p>
            <div className="grid grid-cols-3 gap-2">
              {DEV_QUICK_LOGINS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  disabled={isSubmitting}
                  onClick={async () => {
                    setError(null);
                    setIsSubmitting(true);
                    try {
                      const result = await login({
                        email: account.email,
                        password: DEV_QUICK_LOGIN_PASSWORD,
                      });
                      if (result?.twoFactorRequired)
                        startTwoFactorStep(result.challengeToken, result.method);
                    } catch (err: any) {
                      setError(getErrorMessage(err, 'Test account not found: run pnpm dev:seed'));
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                  className="clip-chamfer-sm border border-amber-400/40 bg-amber-400/10 hover:bg-amber-400 text-amber-400 hover:text-black font-mono text-xs font-bold uppercase py-2 transition cursor-pointer disabled:opacity-50"
                >
                  {account.username}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* FORGOTTEN PASSWORD VIEW */}
        {viewMode === 'forgot-password' && (
          <form onSubmit={handleForgotPasswordSubmit} className="space-y-4 animate-in fade-in">
            <p className="text-xs text-[#a1a4b6] font-mono leading-relaxed">
              {t('auth.forgot.hint')}
            </p>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                {t('auth.field.email')} <span className="text-[#00f59b]">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.field.emailPlaceholder')}
                className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
              />
            </div>

            {captchaSiteKey && (
              <TurnstileWidget
                siteKey={captchaSiteKey}
                onToken={setCaptchaToken}
                resetSignal={captchaResetSignal}
              />
            )}

            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="submit"
                disabled={isSubmitting || captchaBlocking || resendCooldown > 0}
                className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3.5 transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed neon-glow"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-black" />
                ) : resendCooldown > 0 ? (
                  <span>&gt; {t('auth.forgot.wait', { seconds: resendCooldown })}</span>
                ) : (
                  <>
                    <span>&gt; {t('auth.forgot.submit')}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSuccessMessage(null);
                  window.history.replaceState({}, document.title, APP_PATH);
                  setViewMode('login');
                }}
                className="w-full text-center text-[#717588] hover:text-white font-mono text-xs py-2 transition cursor-pointer"
              >
                {'< '}
                {t('auth.backToLogin')}
              </button>
            </div>
          </form>
        )}

        {/* NEW PASSWORD VIEW */}
        {viewMode === 'reset-password' && (
          <form onSubmit={handleResetPasswordSubmit} className="space-y-4 animate-in fade-in">
            <p className="text-xs text-[#a1a4b6] font-mono leading-relaxed">
              {t('auth.reset.hint')}
            </p>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                {t('auth.reset.newPassword')} <span className="text-[#00f59b]">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                  title={showPassword ? t('auth.field.hidePassword') : t('auth.field.showPassword')}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                {t('auth.reset.confirm')} <span className="text-[#00f59b]">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                  title={
                    showConfirmPassword
                      ? t('auth.field.hidePassword')
                      : t('auth.field.showPassword')
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              <PasswordStrengthGauge
                password={password}
                confirmPassword={confirmPassword}
                showConfirmCheck={true}
              />
            </div>

            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3.5 transition-all duration-200 cursor-pointer disabled:opacity-50 neon-glow"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-black" />
                ) : (
                  <>
                    <span>&gt; {t('auth.reset.submit')}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSuccessMessage(null);
                  window.history.replaceState({}, document.title, APP_PATH);
                  setViewMode('login');
                }}
                className="w-full text-center text-[#717588] hover:text-white font-mono text-xs py-2 transition cursor-pointer"
              >
                {'< '}
                {t('auth.reset.cancel')}
              </button>
            </div>
          </form>
        )}

        {/* CARD FOOTER */}
        {viewMode === 'login' && registrationMode === 'open' && (
          <div className="mt-6 pt-5 border-t border-[#262a39] flex items-center justify-between text-xs font-mono">
            <span className="text-[#717588]">{t('auth.footer.noAccount')}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccessMessage(null);
                setViewMode('register');
              }}
              className="text-[#00f59b] hover:underline font-bold cursor-pointer transition"
            >
              {t('auth.footer.createAccount')}
            </button>
          </div>
        )}
        {viewMode === 'login' && registrationMode !== 'open' && (
          <div className="mt-6 pt-5 border-t border-[#262a39] flex items-center justify-center text-xs font-mono">
            <span className="text-[#00f59b]/80 font-semibold flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-[#00f59b]" />
              {registrationMode === 'closed'
                ? t('auth.footer.closed')
                : t('auth.footer.inviteOnly')}
            </span>
          </div>
        )}

        {viewMode === 'register' && (
          <div className="mt-6 pt-5 border-t border-[#262a39] flex items-center justify-between text-xs font-mono">
            <span className="text-[#717588]">{t('auth.footer.hasAccount')}</span>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setInviteCode('');
                setInviteDetails(null);
                try {
                  sessionStorage.removeItem('kzzt_pending_invite');
                } catch {}
                window.history.replaceState({}, document.title, APP_PATH);
                setViewMode('login');
              }}
              className="text-[#00f59b] hover:underline font-bold cursor-pointer transition"
            >
              {t('auth.footer.signIn')}
            </button>
          </div>
        )}

        {/* Cryptography notice */}
        <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] font-mono text-[#4b4e60]">
          <ShieldCheck className="w-3 h-3 text-[#00f59b]" />
          <span>ARGON2ID // ZERO-TRUST // EMAIL VALIDATION REQUIRED</span>
        </div>

        <LegalLinks onOpen={setOpenLegalDoc} className="mt-3" />

        <div className="mt-2 flex items-center justify-center gap-x-2 text-[10px] font-mono uppercase">
          {LOCALES.map(({ value, label }, i) => (
            <React.Fragment key={value}>
              {i > 0 && <span className="text-[#33374a]">//</span>}
              <button
                type="button"
                lang={value}
                onClick={() => setLocale(value)}
                disabled={i18n.resolvedLanguage === value}
                aria-pressed={i18n.resolvedLanguage === value}
                className="text-[#5f6377] hover:text-[#00f59b] disabled:text-[#00f59b] transition cursor-pointer disabled:cursor-default uppercase"
              >
                {label}
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>

      <LegalModal
        isOpen={openLegalDoc !== null}
        initialDoc={openLegalDoc ?? undefined}
        onClose={() => setOpenLegalDoc(null)}
      />
    </div>
  );
}
