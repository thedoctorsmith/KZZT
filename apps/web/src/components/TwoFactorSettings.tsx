import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Loader2,
  AlertCircle,
  Copy,
  Check,
  Download,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { fetchWithAuth } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { copyToClipboard } from '../lib/clipboard';
import { downloadTextFile } from '../lib/codeDownload';
import CodeInput, { holdCodeCheck } from './CodeInput';
import { CyberCheckbox } from './CyberCheckbox';
import i18n from '../i18n';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

type Step = 'idle' | 'password' | 'scan' | 'codes' | 'regenerate' | 'disable';

interface Status {
  enabled: boolean;
  enabledAt: string | null;
  backupCodesRemaining: number;
}

const inputClass =
  'w-full bg-[#111622] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2 text-xs text-white placeholder-[#585b6a] outline-none transition font-mono focus:ring-1 focus:ring-[#00f59b]';
const primaryButton =
  "px-4 py-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-50 flex items-center gap-2 neon-glow clip-chamfer-sm";
const secondaryButton =
  'px-3.5 py-2 bg-[#171c28] hover:bg-[#202738] border border-[#2f3b54] text-[#a0a3b2] hover:text-white font-mono text-xs transition cursor-pointer disabled:opacity-50';

/**
 * Two-factor authentication (TOTP app + backup codes) in Settings > Account & Security.
 */
export function TwoFactorSettings() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const { toast } = useToast();

  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<Step>('idle');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; qrCodeDataUrl: string } | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [codesSaved, setCodesSaved] = useState(false);
  const [copied, setCopied] = useState<'secret' | 'codes' | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/2fa/status`);
      if (res.ok) setStatus(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const reset = (next: Step = 'idle') => {
    setStep(next);
    setPassword('');
    setCode('');
    setError(null);
    setShowPassword(false);
  };

  const call = async (path: string, body: object) => {
    const res = await fetchWithAuth(`${API_BASE_URL}/api/auth/2fa/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || t('twoFactorSettings.thatDidNotWork'));
    return data;
  };

  const run = async (action: () => Promise<void>) => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (err: any) {
      setError(err.message || t('twoFactorSettings.thatDidNotWork'));
    } finally {
      setIsBusy(false);
    }
  };

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const data = await call('setup', { currentPassword: password });
      setSetup({ secret: data.secret, qrCodeDataUrl: data.qrCodeDataUrl });
      reset('scan');
    });
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await holdCodeCheck();
      const data = await call('enable', { code });
      setBackupCodes(data.backupCodes || []);
      setCodesSaved(false);
      setSetup(null);
      reset('codes');
      if (user) updateUser({ ...user, twoFactorEnabled: true });
      toast.success(
        t('twoFactorSettings.twoFactorAuthenticationOnYour'),
        t('twoFactorSettings.security2faActive'),
      );
      loadStatus();
    });
  };

  const handleRegenerate = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await holdCodeCheck();
      const data = await call('backup-codes', { code });
      setBackupCodes(data.backupCodes || []);
      setCodesSaved(false);
      reset('codes');
      loadStatus();
    });
  };

  const handleDisable = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await call('disable', { currentPassword: password, code });
      reset('idle');
      if (user) updateUser({ ...user, twoFactorEnabled: false });
      toast.success(
        t('twoFactorSettings.twoFactorAuthenticationOff'),
        t('twoFactorSettings.security2fa'),
      );
      loadStatus();
    });
  };

  const copy = async (what: 'secret' | 'codes', text: string) => {
    if (await copyToClipboard(text)) {
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    }
  };

  const enabled = Boolean(status?.enabled);

  return (
    <div className="space-y-4 pt-6 border-t border-[#262a39]">
      <div className="flex items-center justify-between border-b border-[#262a39] pb-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#00f59b]" />
          <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider">
            {t('twoFactorSettings.twoFactorAuthentication')}
          </h3>
        </div>
        <span
          className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
            enabled
              ? 'text-[#00f59b] bg-[#00f59b]/10 border-[#00f59b]/30'
              : 'text-[#717588] bg-[#1a1d29] border-[#2c3144]'
          }`}
        >
          {status === null
            ? '…'
            : enabled
              ? t('ringtoneSettings.active')
              : t('twoFactorSettings.inactive')}
        </span>
      </div>

      <p className="font-mono text-xs text-[#9ea1b2] leading-relaxed">
        {t('twoFactorSettings.atEachSignInA')}
      </p>

      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 font-mono text-xs flex items-center gap-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Inactive: turn-on button */}
      {!enabled && step === 'idle' && (
        <button
          type="button"
          onClick={() => reset('password')}
          disabled={status === null}
          className={primaryButton}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{t('twoFactorSettings.turnOnTwoFactorAuthentication')}</span>
        </button>
      )}

      {/* Step 1: password */}
      {step === 'password' && (
        <form onSubmit={handleStart} className="space-y-3 bg-[#171c28] border border-[#2f3b54] p-4">
          <p className="font-mono text-[11px] text-[#cfd2de]">
            {t('twoFactorSettings.confirmYourPasswordToStart')}
          </p>
          <div className="relative flex items-center">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('accountSettingsTab.accountPassword')}
              className={`${inputClass} pr-10`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
              title={showPassword ? t('common.hide') : t('common.show')}
            >
              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" disabled={isBusy || !password} className={primaryButton}>
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>{t('twoFactorSettings.continue')}</span>
            </button>
            <button type="button" onClick={() => reset('idle')} className={secondaryButton}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Step 2: QR code + first code */}
      {step === 'scan' && setup && (
        <form
          onSubmit={handleConfirm}
          className="space-y-4 bg-[#171c28] border border-[#2f3b54] p-4"
        >
          <ol className="font-mono text-[11px] text-[#cfd2de] space-y-1 list-decimal list-inside">
            <li>{t('twoFactorSettings.openYourAuthenticatorAppAnd')}</li>
            <li>{t('twoFactorSettings.scanThisQrCodeOr')}</li>
            <li>{t('twoFactorSettings.enterThe6DigitCode')}</li>
          </ol>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <img
              src={setup.qrCodeDataUrl}
              alt={t('twoFactorSettings.twoFactorAuthenticationSetupQr')}
              className="w-44 h-44 bg-white p-1 shrink-0"
            />
            <div className="space-y-2 min-w-0 w-full">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-[#717588]">
                {t('twoFactorSettings.manualKey')}
              </span>
              <div className="flex items-center gap-2 bg-[#111622] border border-[#262d3f] p-2.5">
                <code className="font-mono text-xs text-[#00f59b] break-all select-all flex-1">
                  {setup.secret}
                </code>
                <button
                  type="button"
                  onClick={() => copy('secret', setup.secret.replace(/\s/g, ''))}
                  className="text-[#717588] hover:text-[#00f59b] transition cursor-pointer shrink-0"
                  title={t('accountSettingsTab.copyTheKey')}
                >
                  {copied === 'secret' ? (
                    <Check className="w-3.5 h-3.5 text-[#00f59b]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <CodeInput value={code} onChange={setCode} autoFocus />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" disabled={isBusy || code.length !== 6} className={primaryButton}>
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>{t('twoFactorSettings.turnOn')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSetup(null);
                reset('idle');
              }}
              className={secondaryButton}
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Backup codes (shown only once) */}
      {step === 'codes' && backupCodes.length > 0 && (
        <div className="space-y-3 bg-[#171c28] border border-amber-400/40 p-4">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="font-mono text-[11px] text-[#cfd2de] leading-relaxed">
              <span className="text-amber-400 font-bold">
                {t('twoFactorSettings.recoveryCodesWriteThemDown')}
              </span>{' '}
              {t('twoFactorSettings.theyWillNeverBeShown')}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 bg-[#111622] border border-[#262d3f] p-3 select-all">
            {backupCodes.map((c) => (
              <code key={c} className="font-mono text-sm text-[#00f59b] tracking-wider text-center">
                {c}
              </code>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copy('codes', backupCodes.join('\n'))}
              className={secondaryButton}
            >
              <span className="inline-flex items-center gap-1.5">
                {copied === 'codes' ? (
                  <Check className="w-3.5 h-3.5 text-[#00f59b]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {t('selfDestructMessage.copy')}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${t('twoFactorSettings.backupFileTitle', { username: user?.username, discriminator: user?.discriminator })}\n\n${backupCodes.join('\n')}\n`,
                  'txt',
                  t('twoFactorSettings.backupFileName'),
                )
              }
              className={secondaryButton}
            >
              <span className="inline-flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                {t('messageRow.download')}
              </span>
            </button>
          </div>
          <CyberCheckbox checked={codesSaved} onChange={setCodesSaved} className="w-fit">
            <span className="font-mono text-[11px] text-[#cfd2de] group-hover:text-white transition-colors">
              {t('twoFactorSettings.iHaveStoredMyRecovery')}
            </span>
          </CyberCheckbox>
          <button
            type="button"
            disabled={!codesSaved}
            onClick={() => {
              setBackupCodes([]);
              reset('idle');
            }}
            className={primaryButton}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{t('common.done')}</span>
          </button>
        </div>
      )}

      {/* Active: status + actions */}
      {enabled && step === 'idle' && status && (
        <div className="space-y-3 bg-[#171c28] border border-[#2f3b54] p-4 font-mono text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#717588]">
              {t('twoFactorSettings.activeSince')}{' '}
              <span className="text-white">
                {status.enabledAt
                  ? new Date(status.enabledAt).toLocaleDateString(i18n.language)
                  : '—'}
              </span>
            </span>
            <span
              className={status.backupCodesRemaining <= 3 ? 'text-amber-400' : 'text-[#717588]'}
            >
              {t('twoFactorSettings.backupCodesLeft', { count: status.backupCodesRemaining })}
            </span>
          </div>
          {status.backupCodesRemaining <= 3 && (
            <p className="text-amber-400 text-[11px]">
              {t('twoFactorSettings.youHaveFewRecoveryCodes')}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" onClick={() => reset('regenerate')} className={secondaryButton}>
              {t('twoFactorSettings.newRecoveryCodes')}
            </button>
            <button
              type="button"
              onClick={() => reset('disable')}
              className="px-3 py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 font-mono text-xs transition cursor-pointer"
            >
              {t('accountSettingsTab.turnOff')}
            </button>
          </div>
        </div>
      )}

      {/* Regenerating the backup codes */}
      {step === 'regenerate' && (
        <form
          onSubmit={handleRegenerate}
          className="space-y-3 bg-[#171c28] border border-[#2f3b54] p-4"
        >
          <p className="font-mono text-[11px] text-[#cfd2de]">
            {t('twoFactorSettings.enterACodeFromYour')}
          </p>
          <CodeInput value={code} onChange={setCode} autoFocus />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={isBusy || code.length !== 6} className={primaryButton}>
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <KeyRound className="w-3.5 h-3.5" />
              )}
              <span>{t('twoFactorSettings.generate')}</span>
            </button>
            <button type="button" onClick={() => reset('idle')} className={secondaryButton}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Turning off: password + code */}
      {step === 'disable' && (
        <form
          onSubmit={handleDisable}
          className="space-y-3 bg-rose-500/5 border border-rose-500/30 p-4"
        >
          <p className="font-mono text-[11px] text-rose-300">
            {t('twoFactorSettings.toTurnOffTwoFactor')}
          </p>
          <input
            type="password"
            required
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('accountSettingsTab.accountPassword')}
            className={inputClass}
          />
          <input
            type="text"
            autoComplete="one-time-code"
            required
            maxLength={12}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^0-9A-Z-]/g, ''))}
            placeholder={t('twoFactorSettings.n123456OrAbcdEfgh')}
            className={`${inputClass} text-center tracking-[0.2em] text-[#00f59b]`}
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={isBusy || !password || code.length < 6}
              className="px-4 py-2 bg-rose-500 hover:bg-rose-400 text-white font-['Space_Grotesk'] text-xs font-bold uppercase transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
            >
              {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('accountSettingsTab.turnOff')}</span>
            </button>
            <button type="button" onClick={() => reset('idle')} className={secondaryButton}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
