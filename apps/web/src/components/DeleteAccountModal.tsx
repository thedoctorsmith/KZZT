import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Trash2, Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react';
import { fetchWithAuth } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Trans, useTranslation } from 'react-i18next';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface DeleteAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Permanent account deletion (GDPR): password + typing "SUPPRIMER".
 */
export function DeleteAccountModal({ isOpen, onClose }: DeleteAccountModalProps) {
  const { t } = useTranslation();
  // Checked by the API, which accepts the word of each language
  const CONFIRMATION_WORD = t('deleteAccount.word');
  const { logout } = useAuth();
  const { toast } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentPassword('');
      setShowPassword(false);
      setConfirmation('');
      setError(null);
      setIsLoading(false);
      setTimeout(() => passwordInputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const canSubmit =
    Boolean(currentPassword) && confirmation.trim() === CONFIRMATION_WORD && !isLoading;

  const handleClose = () => {
    if (isLoading) return;
    onClose();
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setError(null);
    setIsLoading(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/account/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, confirmation: confirmation.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('deleteAccount.failed'));
      }

      toast.info(t('deleteAccount.done'), t('deleteAccount.doneTitle'));
      onClose();
      await logout();
    } catch (err: any) {
      setError(err.message || t('deleteAccount.failed'));
      setIsLoading(false);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-200"
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto bg-[#181a24] border border-[#2c3144] p-6 sm:p-7 shadow-[0_25px_70px_rgba(0,0,0,0.85)] animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Red top accent: destructive action */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-rose-500 to-transparent shadow-[0_0_12px_rgba(244,63,94,0.8)]" />

        <button
          type="button"
          onClick={handleClose}
          className="absolute top-4 right-4 text-[#717588] hover:text-white transition p-1 cursor-pointer"
          aria-label={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {error && (
          <div className="mb-4 flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleDelete} className="space-y-4">
          <div className="text-center space-y-1.5">
            <div className="w-16 h-16 mx-auto mb-3 bg-[#141622] border-2 border-rose-500 shadow-[0_0_25px_rgba(244,63,94,0.35)] flex items-center justify-center clip-chamfer-sm">
              <Trash2 className="w-8 h-8 text-rose-500" />
            </div>
            <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white uppercase tracking-wider">
              {t('deleteAccount.title')}
            </h2>
            <p className="font-mono text-xs text-[#a1a4b6] leading-relaxed">
              {t('deleteAccount.subtitle')}
            </p>
          </div>

          <div className="p-3 bg-[#13151f] border border-[#232736] text-[11px] font-mono text-[#717588] text-left leading-relaxed space-y-2">
            <p>
              <span className="text-rose-400 font-bold">{t('deleteAccount.erasedLabel')}</span>{' '}
              {t('deleteAccount.erased')}
            </p>
            <p>
              <span className="text-[#00f59b] font-bold">{t('deleteAccount.keptLabel')}</span>{' '}
              {t('deleteAccount.kept')}
            </p>
            <p>
              <span className="text-[#00f59b] font-bold">{t('deleteAccount.serversLabel')}</span>{' '}
              {t('deleteAccount.servers')}
            </p>
            <p>{t('deleteAccount.export')}</p>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('changeEmail.step3.currentPassword')} <span className="text-rose-400">*</span>
            </label>
            <div className="relative flex items-center">
              <input
                ref={passwordInputRef}
                type={showPassword ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full bg-[#141622] border border-[#2c3144] focus:border-rose-500 px-3.5 py-2.5 pr-10 text-xs text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-rose-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-[#717588] hover:text-rose-400 transition cursor-pointer"
                title={showPassword ? t('common.hide') : t('common.show')}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              <Trans
                i18nKey="deleteAccount.typeToConfirm"
                values={{ word: CONFIRMATION_WORD }}
                components={{ word: <span className="text-rose-400" /> }}
              />{' '}
              <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value.toUpperCase())}
              placeholder={CONFIRMATION_WORD}
              autoComplete="off"
              spellCheck={false}
              className="w-full bg-[#141622] border border-[#2c3144] focus:border-rose-500 px-3.5 py-2.5 text-xs font-mono font-bold tracking-[0.2em] text-rose-400 placeholder-[#3f4354] outline-none transition uppercase focus:ring-1 focus:ring-rose-500"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isLoading}
              className="w-full sm:flex-1 clip-chamfer border border-[#2c3144] hover:border-[#3e4560] bg-[#1a1d29] hover:bg-[#222638] text-[#d6d8e2] font-mono text-xs py-2.5 transition cursor-pointer uppercase disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full sm:flex-1 clip-chamfer bg-rose-600 hover:bg-rose-500 text-white font-['Space_Grotesk'] font-bold text-xs py-2.5 transition cursor-pointer uppercase shadow-[0_0_15px_rgba(225,29,72,0.4)] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('deleteAccount.deleting')}</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>{t('deleteAccount.submit')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
