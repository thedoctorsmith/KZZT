import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { X, AlertCircle, Loader2, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { LEGAL_VERSION } from '@kzzt/shared';
import { LegalConsentCheckbox, LegalModal } from './LegalDocuments';
import type { LegalDocId } from '../data/legal';
import { ThemeLogo } from './ThemeLogo';
import { useTranslation } from 'react-i18next';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const { t } = useTranslation();
  const { login, register } = useAuth();
  const [isLoginView, setIsLoginView] = useState(true);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [openLegalDoc, setOpenLegalDoc] = useState<LegalDocId | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPendingNotice(null);
    setIsSubmitting(true);

    try {
      if (isLoginView) {
        const result = await login({ email, password });
        if (result?.twoFactorRequired) {
          throw new Error(
            result.method === 'email'
              ? t('authModal.newDeviceSignInFrom')
              : t('authModal.twoFactorAuthenticationRequiredSign'),
          );
        }
        onClose();
      } else {
        const res = await register({
          email,
          username,
          password,
          inviteCode,
          acceptedLegalVersion: LEGAL_VERSION,
        });
        setPendingNotice(res.message);
      }
    } catch (err: any) {
      setError(err.message || t('authModal.somethingWentWrong'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-[#1a1d29] border border-[#2c3144] p-8 shadow-2xl animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Green neon top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />

        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition cursor-pointer"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Titre & Logo Style MONODRIFT */}
        <div className="mb-6">
          <div className="flex items-center gap-2.5 mb-2">
            <ThemeLogo className="w-6 h-6 object-contain" />
            <span className="font-['Space_Grotesk'] font-bold text-lg tracking-wider text-white">
              KZZT<span className="text-[#00f59b]">&gt;&gt;</span>
            </span>
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase mt-3">
            {isLoginView ? t('auth.title.login') : t('authModal.createAnAccount')}
          </h2>
          <p className="text-[#848796] text-xs mt-1 font-mono">
            {isLoginView
              ? t('authModal.secureNodeAuthentication')
              : t('authModal.creatingAnIdentityOnThe')}
          </p>
        </div>

        {/* Error message */}
        {error && (
          <div className="mb-4 flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Pending confirmation message */}
        {pendingNotice && (
          <div className="mb-4 border border-[#00f59b]/30 bg-[#00f59b]/10 p-3 text-xs text-[#00f59b] font-mono">
            {pendingNotice}
          </div>
        )}

        {/* Formulaire */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('auth.field.email')} <span className="text-[#00f59b]">*</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nom@exemple.com"
              className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
            />
          </div>

          {!isLoginView && (
            <>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                  {t('auth.field.username')} <span className="text-[#00f59b]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t('authModal.eGCyberPunk01')}
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
              </div>

              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
                  {t('authModal.inviteCode')}
                </label>
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder={t('authModal.secretCodeOrLink')}
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-[#00f59b] font-mono placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                />
              </div>
            </>
          )}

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
                title={showPassword ? t('auth.field.hidePassword') : t('auth.field.showPassword')}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!isLoginView && (
            <LegalConsentCheckbox
              checked={legalAccepted}
              onChange={setLegalAccepted}
              onOpen={setOpenLegalDoc}
            />
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || (!isLoginView && !legalAccepted)}
              className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3 transition-all duration-200 cursor-pointer disabled:opacity-50 neon-glow"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isLoginView ? (
                <>
                  <span>{t('authModal.signIn')}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </>
              ) : (
                <>
                  <span>{t('authModal.saveTheProfile')}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </>
              )}
            </button>
          </div>
        </form>

        {/* Bascule */}
        <div className="mt-5 text-left text-xs text-[#848796] font-mono">
          {isLoginView ? (
            <span>
              {t('authModal.newToTheNetwork')}{' '}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setIsLoginView(false);
                }}
                className="text-[#00f59b] hover:underline font-bold cursor-pointer ml-1"
              >
                {t('authModal.createAnIdentity')}
              </button>
            </span>
          ) : (
            <span>
              {t('auth.footer.hasAccount')}{' '}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setIsLoginView(true);
                }}
                className="text-[#00f59b] hover:underline font-bold cursor-pointer ml-1"
              >
                {t('auth.footer.signIn')}
              </button>
            </span>
          )}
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
