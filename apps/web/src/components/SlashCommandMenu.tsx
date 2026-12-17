import React from 'react';
import { BarChart2, Code2, Flame, ShieldAlert, Swords, Terminal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

export interface SlashCommandItem {
  id: string;
  name: string; // ex: '/self-destruct'
  label: string;
  description: string;
  /** Channels only (not in private messages) */
  channelOnly?: boolean;
}

export const AVAILABLE_COMMANDS: SlashCommandItem[] = [
  {
    id: 'self-destruct',
    name: '/self-destruct',
    get label() {
      return i18n.t('slashCommandMenu.selfDestruct');
    },
    get description() {
      return i18n.t('slashCommandMenu.ephemeralSelfDestructingMessage');
    },
  },
  {
    id: 'poll',
    name: '/sondage',
    get label() {
      return i18n.t('slashCommandMenu.poll');
    },
    get description() {
      return i18n.t('slashCommandMenu.createAPollInThe');
    },
  },
  {
    id: 'code',
    name: '/code',
    get label() {
      return i18n.t('slashCommandMenu.codeBlock');
    },
    get description() {
      return i18n.t('slashCommandMenu.insertAFrameToPaste');
    },
  },
  {
    id: 'jam',
    name: '/brouiller',
    get label() {
      return i18n.t('app.scrambleTheConversation');
    },
    get description() {
      return i18n.t('slashCommandMenu.hideTheMessagesOnScreen');
    },
  },
  {
    id: 'stealth',
    name: '/stealth',
    get label() {
      return i18n.t('slashCommandMenu.stealthModeTerminal');
    },
    get description() {
      return i18n.t('slashCommandMenu.disguiseTheAppAsA');
    },
  },
  {
    id: 'arena',
    name: '/arene',
    get label() {
      return i18n.t('slashCommandMenu.arenaChallenge');
    },
    get description() {
      return i18n.t('slashCommandMenu.startABotFightIn');
    },
    channelOnly: true,
  },
];

interface SlashCommandMenuProps {
  filter: string; // what the user typed after the slash
  selectedIndex: number;
  onSelect: (command: SlashCommandItem) => void;
  /** Private messages: commands reserved for channels are hidden */
  isDm?: boolean;
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  filter,
  selectedIndex,
  onSelect,
  isDm = false,
}) => {
  const { t } = useTranslation();
  const cleanFilter = filter.toLowerCase().trim();
  const filteredCommands = AVAILABLE_COMMANDS.filter(
    (cmd) =>
      !(isDm && cmd.channelOnly) &&
      (cmd.name.toLowerCase().includes(cleanFilter) ||
        cmd.label.toLowerCase().includes(cleanFilter) ||
        cmd.description.toLowerCase().trim().includes(cleanFilter)),
  );

  if (filteredCommands.length === 0) return null;

  return (
    <div className="absolute bottom-full left-0 mb-2.5 w-full sm:w-[460px] max-w-[calc(100vw-32px)] z-50 pointer-events-auto">
      <div className="bg-[#151722]/98 border border-[#2e3449] backdrop-blur-xl shadow-[0_16px_50px_rgba(0,0,0,0.9)] clip-chamfer-sm overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-3.5 py-2 border-b border-[#262a39] bg-[#11131c] flex items-center justify-between text-[11px] font-mono text-[#717588] uppercase tracking-wider">
          <div className="flex items-center gap-1.5 text-[#00f59b]">
            <Terminal className="w-3.5 h-3.5" />
            <span className="font-bold">{t('slashCommandMenu.availableCommands')}</span>
          </div>
          <span className="text-[10px] text-[#555869]">{t('mentionMenu.tabOrToConfirm')}</span>
        </div>

        {/* List */}
        <div className="p-1.5 space-y-1">
          {filteredCommands.map((cmd, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={cmd.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(cmd);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left transition-all cursor-pointer rounded-xs ${
                  isSelected
                    ? 'bg-[#00f59b]/15 border-l-2 border-[#00f59b] text-white shadow-[inset_0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.1)]'
                    : 'hover:bg-[#1f2230] text-[#a0a3b2] border-l-2 border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 flex items-center justify-center rounded-xs shrink-0 ${
                      isSelected
                        ? 'bg-[#00f59b] text-black shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.45)]'
                        : 'bg-[#222533] text-[#00f59b]'
                    }`}
                  >
                    {cmd.id === 'poll' ? (
                      <BarChart2 className="w-4 h-4" />
                    ) : cmd.id === 'code' ? (
                      <Code2 className="w-4 h-4" />
                    ) : cmd.id === 'jam' ? (
                      <ShieldAlert className="w-4 h-4" />
                    ) : cmd.id === 'arena' ? (
                      <Swords className="w-4 h-4" />
                    ) : (
                      <Flame className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0 truncate">
                    <span className="font-mono font-bold text-xs text-white">{cmd.name}</span>
                    <p className="font-mono text-[11px] text-[#717588] truncate mt-0.5">
                      {cmd.description}
                    </p>
                  </div>
                </div>

                <div className="hidden sm:flex items-center text-[10px] font-mono text-[#555869] shrink-0">
                  ↵
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
