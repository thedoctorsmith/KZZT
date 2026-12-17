import { useState } from 'react';
import { ArrowRight, FileText, Loader2, AlertCircle, LogOut } from 'lucide-react';
import { LEGAL_VERSION } from '@kzzt/shared';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, fetchWithAuth, getErrorMessage } from '../lib/api';
import { CyberGridBackground } from './CyberGridBackground';
import { DeleteAccountModal } from './DeleteAccountModal';
import { LegalConsentCheckbox, LegalLinks, LegalModal } from './LegalDocuments';
import type { LegalDocId } from '../data/legal';
import { useTranslation } from 'react-i18next';

/**
 * Blocking screen shown to accounts that have not yet accepted the current version
 * of the terms of service and privacy policy.
 */
export function LegalAcceptanceScreen() {
  const { t } = useTranslation();
  const { user, logout, updateUser } = useAuth();
  const [accepted, setAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<LegalDocId | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  // First acceptance (account older than the documents) or a new version
  const isUpdate = Boolean(user?.legalAcceptedVersion);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accepted) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/api/auth/legal/accept`, {
        method: 'POST',
        body: JSON.stringify({ version: LEGAL_VERSION }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(data.error || t('legalAcceptanceScreen.couldNotRecordYourAcceptance'));
      updateUser(data.user);
    } catch (err) {
      setError(getErrorMessage(err, t('legalAcceptanceScreen.couldNotRecordYourAcceptance')));
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#141620] flex items-center justify-center p-4 sm:p-6 relative overflow-x-hidden select-none">
      <CyberGridBackground />

      <div className="relative w-full max-w-md max-h-[calc(100vh-2.5rem)] overflow-y-auto my-auto bg-[#1a1d29] border border-[#2c3144] p-6 sm:p-10 shadow-[0_20px_60px_rgba(0,0,0,0.6)] z-10 animate-modal-content">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b] z-20" />

        <div className="mb-6 space-y-2">
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-[#00f59b] uppercase">
            <FileText className="w-3.5 h-3.5" />
            <span>{t('legalAcceptanceScreen.accessProtocol')}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase">
            {isUpdate
              ? t('legalAcceptanceScreen.termsUpdated')
              : t('legalAcceptanceScreen.termsOfUse')}
          </h1>
          <p className="font-mono text-xs text-[#a1a4b6] leading-relaxed">
            {isUpdate
              ? t('legalAcceptanceScreen.kzztsTermsOfUseOr')
              : t('legalAcceptanceScreen.kzztPublishesItsTermsOf')}
          </p>
        </div>

        <form onSubmit={handleAccept} className="space-y-4">
          <LegalConsentCheckbox checked={accepted} onChange={setAccepted} onOpen={setOpenDoc} />

          {error && (
            <div className="flex items-start gap-2 p-3 bg-rose-500/10 border border-rose-500/30 text-rose-300 font-mono text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!accepted || isSubmitting}
            className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3.5 transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed neon-glow"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin text-black" />
            ) : (
              <>
                <span>{t('legalAcceptanceScreen.acceptAndContinue')}</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#262a39] space-y-3">
          <p className="font-mono text-[11px] text-[#717588] leading-relaxed">
            {t('legalAcceptanceScreen.youRefuseYouCanSign')}
          </p>
          <div className="flex items-center justify-between gap-3 text-xs font-mono">
            <button
              type="button"
              onClick={() => void logout()}
              className="flex items-center gap-1.5 text-[#a0a3b2] hover:text-white transition cursor-pointer uppercase"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('legalAcceptanceScreen.signOut')}
            </button>
            <button
              type="button"
              onClick={() => setIsDeleteOpen(true)}
              className="text-rose-400 hover:text-rose-300 hover:underline transition cursor-pointer uppercase"
            >
              {t('legalAcceptanceScreen.deleteMyAccount')}
            </button>
          </div>
        </div>

        <LegalLinks onOpen={setOpenDoc} className="mt-5" />
      </div>

      <LegalModal
        isOpen={openDoc !== null}
        initialDoc={openDoc ?? undefined}
        onClose={() => setOpenDoc(null)}
      />
      <DeleteAccountModal isOpen={isDeleteOpen} onClose={() => setIsDeleteOpen(false)} />
    </div>
  );
}
