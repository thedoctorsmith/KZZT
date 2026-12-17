import React, { useState } from 'react';
import { X, ArrowRight, Loader2, AlertCircle, Compass, Link2 } from 'lucide-react';
import { fetchWithAuth } from '../lib/api';
import { useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface JoinServerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onServerJoined: (server: any) => void;
}

export function JoinServerModal({ isOpen, onClose, onServerJoined }: JoinServerModalProps) {
  const { t } = useTranslation();
  const [inviteInput, setInviteInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;

    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/api/servers/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: inviteInput.trim() }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || t('joinServerModal.couldNotJoinThisServer'));
      }

      onServerJoined(data);
      setInviteInput('');
      onClose();
    } catch (err: any) {
      setError(err.message || t('joinServerModal.invalidInviteLinkOrCode'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApplyExample = (code: string) => {
    setInviteInput(code);
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#1a1d29] border border-[#2c3144] p-5 sm:p-8 shadow-2xl animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Green neon top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b]" />

        {/* Bouton Fermer */}
        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition cursor-pointer"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00f59b] shadow-[0_0_8px_#00f59b]" />
            <span className="font-['Space_Grotesk'] font-bold text-sm tracking-wider text-[#8e92a4] uppercase">
              {t('joinServerModal.networksAndCommunities')}
            </span>
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase">
            {t('joinServerModal.joinAServer')}
          </h2>
          <p className="text-[#848796] text-xs mt-1 font-mono">
            {t('joinServerModal.enterAnInviteLinkOr')}
          </p>
        </div>

        {/* Error message */}
        {error && (
          <div className="mb-5 flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Formulaire */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('joinServerModal.inviteLinkOrCode')} <span className="text-[#00f59b]">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                required
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder={t('joinServerModal.inviteHtkzmakOrHtkzmak', {
                  origin: window.location.origin,
                })}
                className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] pl-3.5 pr-10 py-3 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b] font-mono"
              />
              <Link2 className="w-4 h-4 text-[#585b6a] absolute right-3.5 top-3.5" />
            </div>
          </div>

          {/* Invitation format examples */}
          <div className="space-y-1.5">
            <p className="font-mono text-[10px] text-[#6a6e82] uppercase tracking-wider">
              {t('joinServerModal.invitesCanLookLike')}
            </p>
            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => handleApplyExample('hTKzmak')}
                className="px-2.5 py-1 bg-[#202534] hover:bg-[#282d40] border border-[#2c3144] hover:border-[#00f59b] text-[11px] font-mono text-[#a0a3b5] hover:text-[#00f59b] transition cursor-pointer"
              >
                hTKzmak
              </button>
              <button
                type="button"
                onClick={() => handleApplyExample(`${window.location.origin}/invite/hTKzmak`)}
                className="px-2.5 py-1 bg-[#202534] hover:bg-[#282d40] border border-[#2c3144] hover:border-[#00f59b] text-[11px] font-mono text-[#a0a3b5] hover:text-[#00f59b] transition cursor-pointer"
              >
                {window.location.origin}/invite/hTKzmak
              </button>
            </div>
          </div>

          {/* Help banner */}
          <div className="border border-[#262a39] bg-[#141622] p-3 flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-[#00f59b]/10 border border-[#00f59b]/30 flex items-center justify-center shrink-0 text-[#00f59b]">
              <Compass className="w-4 h-4" />
            </div>
            <div>
              <p className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase">
                {t('joinServerModal.noInvitation')}
              </p>
              <p className="text-[11px] text-[#717588] font-mono mt-0.5 leading-relaxed">
                {t('joinServerModal.askAFriendWhoIs')}
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 font-mono text-xs uppercase text-[#737686] hover:text-white transition cursor-pointer"
            >
              {t('joinServerModal.back')}
            </button>

            <button
              type="submit"
              disabled={isSubmitting || !inviteInput.trim()}
              className="clip-chamfer group flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs tracking-wider uppercase px-6 py-3 transition-all duration-200 cursor-pointer disabled:opacity-50 neon-glow"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin text-black" />
              ) : (
                <>
                  <span>{t('joinServerModal.joinTheServer')}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
