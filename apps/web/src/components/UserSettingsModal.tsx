import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  X,
  User,
  Mic,
  Shield,
  LogOut,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  Keyboard,
  Bot,
  Gamepad2,
} from 'lucide-react';
import { AccountSettingsTab, useAccountSettings } from './settings/AccountSettingsTab';
import { ProfileSettingsTab, useProfileSettings } from './settings/ProfileSettingsTab';
import { VoiceSettingsTab, useVoiceSettings } from './settings/VoiceSettingsTab';
import {
  CustomizationSettingsTab,
  useCustomizationSettings,
} from './settings/CustomizationSettingsTab';
import { ScrollRow } from './ScrollRow';
import { ShortcutList } from './ShortcutsHelp';
import { SteamSettings } from './SteamSettings';
import { ArenaBotSettings } from './ArenaBotSettings';
import { SkinSettings } from './SkinSettings';
import { useTranslation } from 'react-i18next';

interface UserSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAdmin?: () => void;
  initialTab?:
    'profile' | 'voice' | 'customization' | 'skins' | 'arena' | 'steam' | 'shortcuts' | 'account';
  /** Mic test started or stopped: during the test, nothing is sent to the voice channel */
  onMicTestChange?: (testing: boolean) => void;
}

export function UserSettingsModal({
  isOpen,
  onClose,
  onOpenAdmin,
  initialTab,
  onMicTestChange,
}: UserSettingsModalProps) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<
    'profile' | 'voice' | 'customization' | 'skins' | 'arena' | 'steam' | 'shortcuts' | 'account'
  >(initialTab || 'profile');

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Escape closes the settings (unless a sub-window is open on top: it closes first)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelectorAll('.animate-modal-content').length > 1) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  const customization = useCustomizationSettings(isOpen);

  const profile = useProfileSettings();
  const contentRef = useRef<HTMLElement>(null);
  // Each tab opens at the top: keeping the scroll of a long tab sometimes left a short tab empty (WebKit)
  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
  }, [activeTab]);

  const voice = useVoiceSettings(isOpen, onMicTestChange);

  const account = useAccountSettings();

  if (!isOpen || !user) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-0 md:p-4 bg-black/55 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full md:max-w-3xl h-[100dvh] md:h-[620px] md:max-h-[92vh] bg-[#1a1d29] md:border border-[#2c3144] shadow-[0_25px_70px_rgba(0,0,0,0.7)] flex flex-col md:flex-row overflow-hidden clip-chamfer-modal modal-fullscreen-mobile animate-modal-content"
      >
        {/* Green neon top accent */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent z-10" />

        {/* 1. Left navigation column (tabs) */}
        <aside className="w-full md:w-60 bg-[#141620] border-b md:border-b-0 md:border-r border-[#262a39] p-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] md:p-4 flex flex-col md:justify-between shrink-0">
          <div>
            <div className="font-['Space_Grotesk'] text-xs font-bold text-[#717588] tracking-widest uppercase mb-2 md:mb-4 px-1 md:px-2 flex items-center justify-between">
              <span>{t('userSettingsModal.userSettings')}</span>
              <button
                type="button"
                onClick={onClose}
                className="md:hidden font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white px-1 py-2 cursor-pointer"
              >
                {t('shortcutsHelp.close')}
              </button>
            </div>

            {/* Phone: a scrolling row ("more" arrow), like the server settings */}
            <nav aria-label={t('shortcuts.userSettings')}>
              <ScrollRow
                innerClassName="flex md:flex-col gap-1 pb-2 md:pb-0"
                arrowClassName="bg-[#141620]"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'profile'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <User className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.myProfile')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('voice')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'voice'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <Mic className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.voiceDevices')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('customization')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'customization'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.customization')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('skins')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'skins'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.appearance')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('arena')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'arena'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.myBot')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('steam')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'steam'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <Gamepad2 className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.steam')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('shortcuts')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'shortcuts'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <Keyboard className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.shortcuts')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('account')}
                  className={`whitespace-nowrap flex items-center gap-2 md:gap-3 px-3 py-2.5 md:py-2 text-xs font-mono transition shrink-0 min-w-0 ${
                    activeTab === 'account'
                      ? 'bg-[#00f59b]/15 text-[#00f59b] border-b-2 md:border-b-0 md:border-l-2 border-[#00f59b] font-bold'
                      : 'text-[#85899c] hover:text-white hover:bg-[#1e2230]'
                  }`}
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>{t('userSettingsModal.accountSecurity')}</span>
                </button>

                {user?.isAdmin && onOpenAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdmin();
                    }}
                    className="col-span-2 clip-chamfer-sm whitespace-nowrap flex items-center gap-2 md:gap-3 px-3.5 py-2.5 md:py-2 text-xs font-mono text-[#00f59b] hover:bg-[#00f59b]/15 border border-[#00f59b]/40 transition shrink-0 md:mt-2 cursor-pointer font-bold"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0 text-[#00f59b]" />
                    <span>{t('userSettingsModal.adminConsole')}</span>
                  </button>
                )}
              </ScrollRow>
            </nav>
          </div>

          <div className="hidden md:block pt-4 border-t border-[#262a39]">
            <button
              type="button"
              onClick={logout}
              className="clip-chamfer-sm w-full flex items-center justify-center md:justify-start gap-2.5 px-4 py-2 text-xs font-mono border border-rose-500/50 bg-rose-500/20 text-rose-300 hover:bg-rose-500 hover:text-white transition cursor-pointer uppercase font-bold"
            >
              <LogOut className="w-4 h-4" />
              <span>{t('userSettingsModal.signOut')}</span>
            </button>
          </div>
        </aside>

        {/* 2. Main content area */}
        <main
          ref={contentRef}
          className="flex-1 flex flex-col min-w-0 bg-[#1a1d29] overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] md:p-6 relative"
        >
          {/* Close [ESC] button in the top right */}
          <button
            type="button"
            onClick={onClose}
            className="hidden md:block absolute top-4 right-4 p-1.5 text-[#636677] hover:text-[#00f59b] hover:bg-[#202534] transition cursor-pointer rounded z-10"
            title={t('userSettingsModal.closeEsc')}
          >
            <X className="w-5 h-5" />
          </button>

          {/* TAB 1: USER PROFILE */}
          {activeTab === 'profile' && <ProfileSettingsTab profile={profile} />}
          {/* TAB 2: VOICE & DEVICES */}
          {activeTab === 'voice' && <VoiceSettingsTab voice={voice} />}
          {/* TAB: CUSTOMIZATION */}
          {activeTab === 'customization' && (
            <CustomizationSettingsTab customization={customization} />
          )}
          {/* TAB 3: ACCOUNT & SECURITY */}
          {activeTab === 'skins' && <SkinSettings />}

          {activeTab === 'arena' && <ArenaBotSettings />}

          {activeTab === 'steam' && <SteamSettings />}

          {activeTab === 'shortcuts' && (
            <div className="max-w-xl space-y-6 animate-in fade-in duration-200">
              <div className="md:pr-8">
                <h2 className="font-['Space_Grotesk'] text-lg font-bold text-white tracking-wide uppercase">
                  {t('shortcutsHelp.keyboardShortcuts')}
                </h2>
              </div>
              <ShortcutList />
            </div>
          )}

          {activeTab === 'account' && <AccountSettingsTab account={account} />}
        </main>
      </div>
    </div>
  );
}
