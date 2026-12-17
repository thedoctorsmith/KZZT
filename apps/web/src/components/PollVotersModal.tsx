import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Users, Check, Loader2 } from 'lucide-react';
import { ScrollRow } from './ScrollRow';
import { fetchWithAuth } from '../lib/api';
import type { PollData } from '@kzzt/shared';
import { useTranslation } from 'react-i18next';

interface VoterProfile {
  id: string;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
}

interface PollVotersModalProps {
  isOpen: boolean;
  onClose: () => void;
  poll: PollData;
  messageId?: string;
  initialOptionId?: string;
}

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

export const PollVotersModal: React.FC<PollVotersModalProps> = ({
  isOpen,
  onClose,
  poll,
  messageId,
  initialOptionId,
}) => {
  const { t } = useTranslation();
  const [activeOptionId, setActiveOptionId] = useState<string>(
    initialOptionId || poll.options[0]?.id || '',
  );
  const [votersByOption, setVotersByOption] = useState<Record<string, VoterProfile[]>>({});
  const [isLoading, setIsLoading] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);

  // Sync the active option with the initial one
  useEffect(() => {
    if (initialOptionId) {
      setActiveOptionId(initialOptionId);
    } else if (poll.options[0]?.id) {
      setActiveOptionId(poll.options[0].id);
    }
  }, [initialOptionId, poll.options]);

  // Close on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen, onClose]);

  // Load the voters' profiles from the API
  useEffect(() => {
    if (!isOpen || !messageId) return;

    let isMounted = true;
    async function loadVoters() {
      setIsLoading(true);
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/messages/${messageId}/poll/voters`);
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.votersByOption) {
            setVotersByOption(data.votersByOption);
          }
        }
      } catch (err) {
        console.warn('Erreur chargement des votants du sondage:', err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadVoters();

    return () => {
      isMounted = false;
    };
  }, [isOpen, messageId]);

  if (!isOpen) return null;

  const totalVotes = poll.options.reduce((sum, opt) => sum + opt.votes.length, 0);
  const activeOption = poll.options.find((o) => o.id === activeOptionId) || poll.options[0];
  const activeVoters = activeOption ? votersByOption[activeOption.id] || [] : [];
  const activeVoteCount = activeOption ? activeOption.votes.length : 0;
  const activePercentage = totalVotes > 0 ? Math.round((activeVoteCount / totalVotes) * 100) : 0;

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 animate-modal-backdrop select-none"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg max-h-[85vh] bg-[#1a1d29] border border-[#2c3144] shadow-2xl flex flex-col overflow-hidden animate-modal-content text-white"
      >
        {/* Green neon top accent */}
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b]" />

        {/* Bouton fermer */}
        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition cursor-pointer z-10"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal header */}
        <div className="p-5 sm:p-6 pb-4 border-b border-[#2c3144]/60 bg-[#171a26]">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00f59b] animate-pulse shadow-[0_0_8px_#00f59b]" />
            <span className="font-mono text-[10px] tracking-widest uppercase text-[#00f59b]">
              {t('pollVotersModal.moduleVoteDetails')}
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase truncate pr-8">
            {poll.question}
          </h2>
          <div className="flex items-center gap-2 mt-1.5 font-mono text-[11px] text-[#717588]">
            <span className="text-[#00f59b] font-bold">
              {totalVotes}{' '}
              {totalVotes > 1
                ? t('pollVotersModal.votesInTotal')
                : t('pollVotersModal.voteInTotal')}
            </span>
            <span>//</span>
            <span className="uppercase">
              {poll.allowMultiple
                ? t('pollVotersModal.multipleChoice')
                : t('pollVotersModal.singleChoice')}
            </span>
          </div>
        </div>

        {/* Tab picker for each poll choice */}
        <ScrollRow
          className="border-b border-[#2c3144]/40 bg-[#141724]"
          innerClassName="flex items-center gap-2 px-5 sm:px-6 pt-3 pb-2.5"
          arrowClassName="bg-[#141724]"
        >
          {poll.options.map((opt) => {
            const isSelected = activeOptionId === opt.id;
            const count = opt.votes.length;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setActiveOptionId(opt.id)}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-mono uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shrink-0 border ${
                  isSelected
                    ? 'border-[#00f59b] bg-[#00f59b]/15 text-[#00f59b] font-bold shadow-[0_0_10px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
                    : 'border-[#2c3144] bg-[#1a1d29] text-[#848796] hover:text-white hover:border-[#3a4057]'
                }`}
              >
                {opt.emoji && <span className="text-sm">{opt.emoji}</span>}
                <span className="truncate max-w-[130px]">{opt.text}</span>
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                    isSelected ? 'bg-[#00f59b] text-black' : 'bg-[#232738] text-[#848796]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </ScrollRow>

        {/* Details of the active answer */}
        <div className="px-5 sm:px-6 py-2.5 bg-[#12141e] border-b border-[#2c3144]/30 flex items-center justify-between font-mono text-xs">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <span className="text-[#00f59b] font-bold">{t('pollVotersModal.answer')}</span>
            <span className="text-white font-semibold truncate">
              {activeOption ? activeOption.text : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#717588] shrink-0 text-[11px]">
            <span className="text-[#00f59b] font-bold">
              {activeVoteCount} {activeVoteCount > 1 ? 'votes' : 'vote'}
            </span>
            <span>({activePercentage}%)</span>
          </div>
        </div>

        {/* Voters for the selected answer */}
        <div className="p-5 sm:p-6 overflow-y-auto max-h-[46vh] space-y-2">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-12 text-[#717588] font-mono text-xs uppercase gap-3">
              <Loader2 className="w-5 h-5 animate-spin text-[#00f59b]" />
              <span>{t('pollVotersModal.loadingTheVotes')}</span>
            </div>
          ) : activeVoteCount === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 border border-dashed border-[#2c3144] p-6 text-center">
              <Users className="w-8 h-8 text-[#3e455f] mb-2" />
              <p className="font-mono text-xs uppercase tracking-wider text-[#717588]">
                {t('pollVotersModal.noVotesForThisAnswer')}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#2c3144]/40 border border-[#2c3144] bg-[#141724]">
              {activeVoters.length > 0
                ? activeVoters.map((voter) => (
                    <div
                      key={voter.id}
                      className="flex items-center justify-between p-3 hover:bg-[#1a1d29] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Avatar Cyberpunk */}
                        <div className="relative w-9 h-9 border border-[#2c3144] bg-[#1e2230] flex items-center justify-center shrink-0">
                          {voter.avatarUrl ? (
                            <img
                              src={voter.avatarUrl}
                              alt={voter.username}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="font-mono font-bold text-xs text-[#00f59b]">
                              {voter.username.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 bg-[#00f59b] shadow-[0_0_6px_#00f59b]" />
                        </div>

                        {/* Identity */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-xs text-white truncate">
                              {voter.username}
                            </span>
                            <span className="font-mono text-[10px] text-[#717588]">
                              #{voter.discriminator || '0001'}
                            </span>
                          </div>
                          <p className="font-mono text-[9px] text-[#00f59b] uppercase tracking-wider">
                            {t('pollVotersModal.voteRecorded')}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-[#00f59b] font-mono text-[10px] uppercase font-bold shrink-0">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>{t('pollVotersModal.voted')}</span>
                      </div>
                    </div>
                  ))
                : /* Fallback while the profile list is syncing */
                  activeOption?.votes.map((userId) => (
                    <div
                      key={userId}
                      className="flex items-center justify-between p-3 hover:bg-[#1a1d29] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 border border-[#2c3144] bg-[#1e2230] flex items-center justify-center shrink-0 font-mono text-xs text-[#00f59b]">
                          ID
                        </div>
                        <div className="min-w-0 font-mono text-xs text-white truncate">
                          {userId}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[#00f59b] font-mono text-[10px] uppercase font-bold shrink-0">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>{t('pollVotersModal.voted')}</span>
                      </div>
                    </div>
                  ))}
            </div>
          )}
        </div>

        {/* Modal footer */}
        <div className="p-3.5 px-6 border-t border-[#2c3144]/60 bg-[#171a26] flex items-center justify-between font-mono text-[11px] text-[#717588]">
          <span className="text-[10px] uppercase tracking-wider">
            {t('pollVotersModal.networkPollLive')}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition py-1 cursor-pointer"
          >
            {t('shortcutsHelp.close')}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};
