import React, { useEffect } from 'react';
import { X, Mic, MessageSquare, Shield, Sliders, Sparkles } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';

interface WelcomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  username: string;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({ isOpen, onClose, username }) => {
  const { t } = useTranslation();
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg bg-[#13151f] border border-[#262a39] border-t-2 border-t-[#00f59b] shadow-[0_0_50px_rgba(var(--theme-color-rgb,0,245,155),0.15)] clip-chamfer p-6 sm:p-7 space-y-6 text-left relative animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-[#00f59b] uppercase mb-1.5">
              <span className="w-2 h-2 rounded-full bg-[#00f59b] animate-pulse shadow-[0_0_8px_#00f59b]" />
              <span>{t('welcome.tag')}</span>
            </div>
            <h2 className="font-['Space_Grotesk'] font-bold text-xl sm:text-2xl text-white tracking-wide uppercase">
              {t('welcome.title')}
            </h2>
            <p className="font-mono text-xs text-[#a1a4b6] mt-1">
              <Trans
                i18nKey="welcome.activeFor"
                values={{ username }}
                components={{ name: <span className="text-[#00f59b] font-bold" /> }}
              />
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-sm border border-[#2c3144] hover:border-[#00f59b]/50 bg-[#1a1d29] hover:bg-[#202536] text-[#717588] hover:text-[#00f59b] flex items-center justify-center transition cursor-pointer shrink-0"
            title={t('common.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Feature Highlights Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Feature 1 */}
          <div className="p-3 border border-[#262a39] bg-[#171926] rounded-sm space-y-1.5 group hover:border-[#00f59b]/40 transition">
            <div className="flex items-center gap-2 text-[#00f59b]">
              <Mic className="w-4 h-4" />
              <span className="font-mono text-[11px] font-bold tracking-wider uppercase text-white group-hover:text-[#00f59b] transition">
                {t('welcome.audio.title')}
              </span>
            </div>
            <p className="text-[11px] text-[#8e92a8] leading-relaxed">{t('welcome.audio.body')}</p>
          </div>

          {/* Feature 2 */}
          <div className="p-3 border border-[#262a39] bg-[#171926] rounded-sm space-y-1.5 group hover:border-[#00f59b]/40 transition">
            <div className="flex items-center gap-2 text-[#00f59b]">
              <MessageSquare className="w-4 h-4" />
              <span className="font-mono text-[11px] font-bold tracking-wider uppercase text-white group-hover:text-[#00f59b] transition">
                {t('welcome.messages.title')}
              </span>
            </div>
            <p className="text-[11px] text-[#8e92a8] leading-relaxed">
              {t('welcome.messages.body')}
            </p>
          </div>

          {/* Feature 3 */}
          <div className="p-3 border border-[#262a39] bg-[#171926] rounded-sm space-y-1.5 group hover:border-[#00f59b]/40 transition">
            <div className="flex items-center gap-2 text-[#00f59b]">
              <Shield className="w-4 h-4" />
              <span className="font-mono text-[11px] font-bold tracking-wider uppercase text-white group-hover:text-[#00f59b] transition">
                {t('welcome.security.title')}
              </span>
            </div>
            <p className="text-[11px] text-[#8e92a8] leading-relaxed">
              {t('welcome.security.body')}
            </p>
          </div>

          {/* Feature 4 */}
          <div className="p-3 border border-[#262a39] bg-[#171926] rounded-sm space-y-1.5 group hover:border-[#00f59b]/40 transition">
            <div className="flex items-center gap-2 text-[#00f59b]">
              <Sliders className="w-4 h-4" />
              <span className="font-mono text-[11px] font-bold tracking-wider uppercase text-white group-hover:text-[#00f59b] transition">
                {t('welcome.profile.title')}
              </span>
            </div>
            <p className="text-[11px] text-[#8e92a8] leading-relaxed">
              {t('welcome.profile.body')}
            </p>
          </div>
        </div>

        {/* Footer Action */}
        <div className="pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full clip-chamfer bg-[#00f59b] hover:bg-white text-black font-mono font-bold text-xs py-3 tracking-wider uppercase transition cursor-pointer shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.3)] hover:shadow-[0_0_25px_rgba(255,255,255,0.4)] flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-black" />
            <span>{t('welcome.enter')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
