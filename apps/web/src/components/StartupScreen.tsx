import { ThemeLogo } from './ThemeLogo';
import { useTranslation } from 'react-i18next';
// Startup screen (session, then loading the account data)
export function StartupScreen({ note }: { note?: string | null }) {
  const { t } = useTranslation();
  return (
    <div className="h-screen w-screen bg-[#141722] flex flex-col items-center justify-center text-white font-mono gap-3 select-none">
      <div className="relative">
        <div className="w-12 h-12 p-2 border border-[#00f59b]/40 bg-[#00f59b]/10 rounded-xl flex items-center justify-center shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.25)] animate-pulse">
          <ThemeLogo className="w-full h-full object-contain" />
        </div>
      </div>
      <div className="flex items-center gap-2 text-xs text-[#8e92a4] font-['Space_Grotesk'] tracking-widest uppercase">
        <span className="font-bold text-white">KZZT</span>
        <span className="text-[#00f59b]">{t('startupScreen.bootingTheNode')}</span>
      </div>
      {note && <p className="text-[11px] text-[#717486] font-mono text-center px-4">{note}</p>}
    </div>
  );
}
