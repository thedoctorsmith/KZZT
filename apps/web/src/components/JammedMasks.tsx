import React from 'react';
import { Radio, BarChart2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const JammedMediaMask: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t } = useTranslation();
  return (
    <div
      className={`relative overflow-hidden border border-[#00f59b]/30 bg-[#0d121c]/90 p-4 select-none rounded-xs my-1 max-w-md ${className}`}
    >
      {/* Radar interference scanlines */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(0,245,155,0.04)_1px,transparent_1px)] bg-[size:100%_4px] pointer-events-none" />

      <div className="relative z-10 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xs bg-[#00f59b]/10 border border-[#00f59b]/40 flex items-center justify-center shrink-0">
          <Radio className="w-4 h-4 text-[#00f59b] animate-pulse" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#00f59b] tracking-wider uppercase">
            <span>{t('jammedMasks.visualSignalScrambled')}</span>
          </div>
          <p className="font-mono text-[10px] text-[#717588] truncate">
            {t('jammedMasks.attachmentHiddenByTheStealth')}
          </p>
        </div>
      </div>
    </div>
  );
};

export const JammedPollMask: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t } = useTranslation();
  return (
    <div
      className={`relative overflow-hidden border border-[#00f59b]/30 bg-[#0d121c]/90 p-4 select-none rounded-xs my-2 max-w-lg ${className}`}
    >
      {/* Radar interference scanlines */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(0,245,155,0.04)_1px,transparent_1px)] bg-[size:100%_4px] pointer-events-none" />

      <div className="relative z-10 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xs bg-[#00f59b]/10 border border-[#00f59b]/40 flex items-center justify-center shrink-0">
          <BarChart2 className="w-4 h-4 text-[#00f59b] animate-pulse" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#00f59b] tracking-wider uppercase">
            <span>{t('jammedMasks.pollScrambled')}</span>
          </div>
          <p className="font-mono text-[10px] text-[#717588]">
            {t('jammedMasks.votesAndOptionsTemporarilyHidden')}
          </p>
        </div>
      </div>
    </div>
  );
};
