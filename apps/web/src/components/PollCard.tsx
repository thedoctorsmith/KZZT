import React, { useState, useEffect } from 'react';
import { Check } from 'lucide-react';
import type { PollData } from '@kzzt/shared';
import { PollVotersModal } from './PollVotersModal';
import { useTranslation } from 'react-i18next';

interface PollCardProps {
  poll: PollData;
  currentUserId: string;
  messageId?: string;
  onVote: (optionIds: string[], clear?: boolean) => void;
}

function AnimatedPercentage({ target, active }: { target: number; active: boolean }) {
  const [val, setVal] = useState(active ? target : 0);

  useEffect(() => {
    if (!active) {
      setVal(0);
      return;
    }
    const duration = 750;
    const startTime = performance.now();

    const update = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(eased * target));
      if (progress < 1) {
        requestAnimationFrame(update);
      }
    };

    const frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [target, active]);

  return <span>{val}%</span>;
}

export const PollCard: React.FC<PollCardProps> = ({ poll, currentUserId, messageId, onVote }) => {
  const { t } = useTranslation();
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [showResultsManually, setShowResultsManually] = useState(false);
  const [animateProgress, setAnimateProgress] = useState(false);
  const [votersModalState, setVotersModalState] = useState<{
    isOpen: boolean;
    selectedOptionId?: string;
  }>({ isOpen: false });

  // Has the user already voted in this poll?
  const userVotedOptionIds = poll.options
    .filter((opt) => opt.votes.includes(currentUserId))
    .map((opt) => opt.id);
  const hasUserVoted = userVotedOptionIds.length > 0;

  // Expired status
  const isExpired = new Date(poll.expiresAt).getTime() <= Date.now() || Boolean(poll.closedAt);

  // Total vote count
  const totalVotes = poll.options.reduce((sum, opt) => sum + opt.votes.length, 0);

  // Highest score, to find the winner(s)
  const maxVotes = Math.max(...poll.options.map((o) => o.votes.length), 0);

  // Time left
  const timeRemainingText = (() => {
    if (isExpired) return t('pollCard.pollExpired');
    const diff = new Date(poll.expiresAt).getTime() - Date.now();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    if (hours < 1) {
      const mins = Math.max(1, Math.floor(diff / (1000 * 60)));
      return t('pollCard.minutesLeft', { count: mins });
    }
    if (hours < 24) {
      return t('pollCard.hoursLeft', { count: hours });
    }
    const days = Math.floor(hours / 24);
    return t('pollCard.daysLeft', { count: days });
  })();

  // Should the result bars be shown?
  const isShowingResults = hasUserVoted || isExpired || showResultsManually;

  // Animate the bar from 0 to X % on vote or when results show
  useEffect(() => {
    if (isShowingResults) {
      setAnimateProgress(false);
      const timer = setTimeout(() => {
        setAnimateProgress(true);
      }, 50);
      return () => clearTimeout(timer);
    } else {
      setAnimateProgress(false);
    }
  }, [isShowingResults]);

  const handleToggleSelect = (optionId: string) => {
    if (isExpired || hasUserVoted) return;

    if (poll.allowMultiple) {
      if (selectedOptionIds.includes(optionId)) {
        setSelectedOptionIds(selectedOptionIds.filter((id) => id !== optionId));
      } else {
        setSelectedOptionIds([...selectedOptionIds, optionId]);
      }
    } else {
      setSelectedOptionIds([optionId]);
    }
  };

  const handleVoteSubmit = () => {
    if (selectedOptionIds.length === 0 || isExpired) return;
    onVote(selectedOptionIds, false);
    setSelectedOptionIds([]);
  };

  const handleClearVote = () => {
    if (isExpired) return;
    onVote([], true);
    setSelectedOptionIds([]);
    setShowResultsManually(false);
  };

  return (
    <div className="w-full max-w-md bg-[#161925] border border-[#2c3144] p-4 sm:p-5 my-2 text-white shadow-xl select-none relative group">
      {/* Neon top accent */}
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b]/60 to-transparent" />

      {/* Poll header */}
      <div className="mb-3.5">
        <div className="flex items-center gap-2 mb-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b]" />
          <span className="font-mono text-[9px] tracking-widest uppercase text-[#00f59b]">
            {t('pollCard.poll')}{' '}
            {poll.allowMultiple ? t('pollCard.multipleChoice') : t('pollCard.singleChoice')}
          </span>
        </div>
        <h3 className="text-sm sm:text-base font-bold text-white tracking-wide font-['Space_Grotesk'] leading-snug">
          {poll.question}
        </h3>
      </div>

      {/* Options */}
      <div className="space-y-2">
        {poll.options.map((opt) => {
          const isSelectedLocally = selectedOptionIds.includes(opt.id);
          const userVotedThis = opt.votes.includes(currentUserId);
          const voteCount = opt.votes.length;
          const percentage = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
          const isWinner = isExpired && voteCount > 0 && voteCount === maxVotes;

          if (isShowingResults) {
            // Results view with a bar animated from 0 to X %
            return (
              <div
                key={opt.id}
                className={`relative overflow-hidden border p-3 transition-all flex items-center justify-between font-mono text-xs uppercase tracking-wider ${
                  userVotedThis
                    ? 'border-[#00f59b] bg-[#1f2736]'
                    : isWinner
                      ? 'border-[#00f59b]/60 bg-[#1a2230]'
                      : 'border-[#2c3144] bg-[#1a1d29]'
                }`}
              >
                {/* Animated progress bar fill */}
                <div
                  className={`absolute top-0 bottom-0 left-0 ${
                    userVotedThis ? 'bg-[#00f59b]/25' : isWinner ? 'bg-[#00f59b]/15' : 'bg-white/5'
                  }`}
                  style={{
                    width: animateProgress ? `${percentage}%` : '0%',
                    transition: 'width 0.75s cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  {/* Neon edge on the right of the growing bar */}
                  {(userVotedThis || isWinner) && percentage > 0 && (
                    <div className="absolute top-0 bottom-0 right-0 w-[2px] bg-[#00f59b] shadow-[0_0_8px_#00f59b]" />
                  )}
                </div>

                {/* Contenu Option */}
                <div className="relative z-10 flex items-center gap-2.5 min-w-0 pr-3">
                  {opt.emoji && <span className="text-base shrink-0">{opt.emoji}</span>}
                  <span
                    className={`truncate font-semibold ${userVotedThis ? 'text-white' : 'text-[#c4c7d4]'}`}
                  >
                    {opt.text}
                  </span>
                  {isWinner && (
                    <span className="text-[9px] px-1.5 py-0.5 bg-[#00f59b]/20 text-[#00f59b] border border-[#00f59b]/40 font-bold shrink-0">
                      {t('pollCard.winner')}
                    </span>
                  )}
                </div>

                {/* Figures & vote indicator */}
                <div className="relative z-10 flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setVotersModalState({ isOpen: true, selectedOptionId: opt.id });
                    }}
                    title={t('pollCard.seeWhoVotedForThis')}
                    className="text-[11px] font-mono text-[#848796] hover:text-[#00f59b] hover:bg-[#00f59b]/10 px-1.5 py-0.5 border border-transparent hover:border-[#00f59b]/30 transition-all cursor-pointer"
                  >
                    {voteCount} {voteCount > 1 ? 'votes' : 'vote'}
                  </button>
                  <span className="text-xs font-bold text-[#00f59b] min-w-[36px] text-right">
                    <AnimatedPercentage target={percentage} active={animateProgress} />
                  </span>
                  {userVotedThis && (
                    <div className="w-4 h-4 bg-[#00f59b] text-black flex items-center justify-center shrink-0 ml-1 shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.4)]">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                  )}
                </div>
              </div>
            );
          }

          // Selection / vote view
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleToggleSelect(opt.id)}
              className={`w-full text-left border p-3 transition-all flex items-center justify-between cursor-pointer font-mono text-xs uppercase tracking-wider ${
                isSelectedLocally
                  ? 'border-[#00f59b] bg-[#00f59b]/15 text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
                  : 'border-[#2c3144] bg-[#1a1d29] hover:border-[#00f59b]/60 hover:bg-[#1f2331] text-[#c4c7d4]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                {opt.emoji && <span className="text-base shrink-0">{opt.emoji}</span>}
                <span className="truncate font-semibold">{opt.text}</span>
              </div>

              {/* Geometric selection indicator */}
              <div
                className={`w-4 h-4 flex items-center justify-center border transition-all shrink-0 ${
                  isSelectedLocally
                    ? 'bg-[#00f59b] border-[#00f59b] text-black shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.4)]'
                    : 'border-[#3a4057] bg-[#131520]'
                }`}
              >
                {isSelectedLocally && <Check className="w-3 h-3 stroke-[3]" />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Poll footer */}
      <div className="mt-4 pt-3 border-t border-[#2c3144] flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#848796]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setVotersModalState({ isOpen: true, selectedOptionId: poll.options[0]?.id })
            }
            title={t('pollCard.seeTheVoteDetails')}
            className="text-[#00f59b] font-bold hover:underline cursor-pointer flex items-center gap-1"
          >
            {totalVotes} {totalVotes > 1 ? t('pollCard.votes') : t('pollCard.vote')}
          </button>
          <span>//</span>
          <span className={isExpired ? 'text-rose-400 font-bold' : 'text-[#848796]'}>
            {timeRemainingText.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!hasUserVoted && !isExpired && (
            <>
              <button
                type="button"
                onClick={() => setShowResultsManually(!showResultsManually)}
                className="uppercase tracking-wider text-[#848796] hover:text-white px-2 py-1 hover:bg-[#1f2331] border border-transparent hover:border-[#2c3144] transition-colors cursor-pointer"
              >
                {showResultsManually ? t('common.hide') : t('pollCard.results')}
              </button>

              <button
                type="button"
                disabled={selectedOptionIds.length === 0}
                onClick={handleVoteSubmit}
                className="clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider px-4 py-1.5 transition-all neon-glow disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              >
                {t('pollCard.vote2')}
              </button>
            </>
          )}

          {hasUserVoted && !isExpired && (
            <button
              type="button"
              onClick={handleClearVote}
              className="uppercase tracking-wider text-rose-400 hover:text-rose-300 px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 transition-all cursor-pointer"
            >
              {t('pollCard.cancelMyVote')}
            </button>
          )}
        </div>
      </div>

      {/* Vote details modal */}
      {votersModalState.isOpen && (
        <PollVotersModal
          isOpen={votersModalState.isOpen}
          onClose={() => setVotersModalState({ isOpen: false })}
          poll={poll}
          messageId={messageId}
          initialOptionId={votersModalState.selectedOptionId}
        />
      )}
    </div>
  );
};
