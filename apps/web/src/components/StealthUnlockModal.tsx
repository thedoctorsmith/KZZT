import React, { useState, useEffect, useRef } from 'react';
import { KeyRound, Eye, EyeOff, Unlock, X, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';

interface StealthUnlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const StealthUnlockModal: React.FC<StealthUnlockModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { verifyStealthKeyLocal } = useAuth();
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setKeyInput('');
      setError(null);
      setShowKey(false);
      setIsShaking(false);
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim()) return;

    setIsVerifying(true);
    setError(null);

    try {
      const isValid = await verifyStealthKeyLocal(keyInput.trim());
      if (isValid) {
        onSuccess();
        onClose();
      } else {
        setError(t('stealthUnlockModal.wrongDecryptionKeyAccessDenied'));
        setIsShaking(true);
        setTimeout(() => setIsShaking(false), 500);
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    } catch {
      setError(t('stealthUnlockModal.couldNotCheckTheKey'));
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-modal-backdrop">
      <div
        className={`relative w-full max-w-md bg-[#111622] border border-[#00f59b]/50 shadow-[0_0_40px_rgba(var(--theme-color-rgb,0,245,155),0.2)] p-6 clip-chamfer animate-modal-content ${
          isShaking ? 'animate-[shake_0.4s_ease-in-out]' : ''
        }`}
      >
        {/* Background radar interference lines */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,245,155,0.03)_1px,transparent_1px)] bg-[size:100%_4px] pointer-events-none" />

        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-[#717588] hover:text-[#00f59b] transition p-1"
          title={t('stealthUnlockModal.closeEsc')}
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xs bg-[#00f59b]/10 border border-[#00f59b]/50 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5 text-[#00f59b]" />
          </div>
          <div>
            <h2 className="font-['Space_Grotesk'] text-base font-bold text-white tracking-wider uppercase">
              {t('stealthUnlockModal.decryptionProtocol')}
            </h2>
            <p className="font-mono text-[11px] text-[#00f59b] tracking-wide">
              {t('stealthUnlockModal.signalScramblingActiveLocked')}
            </p>
          </div>
        </div>

        <p className="font-mono text-xs text-[#a0a3b2] mb-5 leading-relaxed">
          {t('stealthUnlockModal.enterTheSecretKeyYou')}{' '}
          <span className="text-[#00f59b] font-bold">{t('userSettingsModal.accountSecurity')}</span>{' '}
          {t('stealthUnlockModal.toDecryptTheConversationInstantly')}
        </p>

        {/* Error message */}
        {error && (
          <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/40 text-rose-400 font-mono text-xs flex items-center gap-2 animate-in fade-in">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('accountSettingsTab.secretDecryptionKey')}{' '}
              <span className="text-[#00f59b]">*</span>
            </label>
            <div className="relative flex items-center">
              <input
                ref={inputRef}
                type={showKey ? 'text' : 'password'}
                maxLength={25}
                required
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="••••••••••••"
                className="w-full bg-[#171c28] border border-[#2f3b54] focus:border-[#00f59b] px-3.5 py-2.5 pr-10 text-xs text-[#00f59b] placeholder-[#585b6a] outline-none transition font-mono tracking-wider focus:ring-1 focus:ring-[#00f59b]"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 text-[#717588] hover:text-[#00f59b] transition cursor-pointer"
                title={showKey ? t('common.hide') : t('common.show')}
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 bg-[#171c28] hover:bg-[#202738] border border-[#2f3b54] text-[#a0a3b2] font-mono text-xs transition cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isVerifying || !keyInput.trim()}
              className="px-4 py-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-50 flex items-center gap-2 neon-glow clip-chamfer-sm"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>
                {isVerifying
                  ? t('accountSettingsTab.checking')
                  : t('stealthUnlockModal.decryptTheFeed')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
