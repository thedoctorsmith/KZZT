import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Trash2, Plus, Smile, ChevronDown, Check, Clock, ArrowRight } from 'lucide-react';
import type { PollData, PollOption } from '@kzzt/shared';
import { CyberCheckbox } from './CyberCheckbox';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

interface CreatePollModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (poll: PollData) => void;
}

interface OptionItem {
  id: string;
  text: string;
  emoji?: string;
}

const DURATION_OPTIONS = [
  {
    get label() {
      return i18n.t('createPollModal.n1Hour');
    },
    hours: 1,
  },
  {
    get label() {
      return i18n.t('createPollModal.n4Hours');
    },
    hours: 4,
  },
  {
    get label() {
      return i18n.t('createPollModal.n8Hours');
    },
    hours: 8,
  },
  {
    get label() {
      return i18n.t('createPollModal.n24Hours');
    },
    hours: 24,
  },
  {
    get label() {
      return i18n.t('createPollModal.n3Days');
    },
    hours: 72,
  },
  {
    get label() {
      return i18n.t('createPollModal.n1Week');
    },
    hours: 168,
  },
  {
    get label() {
      return i18n.t('createPollModal.n2Weeks');
    },
    hours: 336,
  },
];

const QUICK_EMOJIS = ['👍', '👎', '❤️', '🔥', '🎉', '🚀', '👀', '🎮', '💡', '✅'];

export const CreatePollModal: React.FC<CreatePollModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const { t } = useTranslation();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<OptionItem[]>([
    { id: '1', text: '' },
    { id: '2', text: '' },
  ]);
  const [durationHours, setDurationHours] = useState(24);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [isDurationOpen, setIsDurationOpen] = useState(false);
  const [durationCoords, setDurationCoords] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const [emojiPickerTargetIndex, setEmojiPickerTargetIndex] = useState<number | null>(null);

  const modalRef = useRef<HTMLDivElement>(null);
  const durationButtonRef = useRef<HTMLButtonElement>(null);
  const durationDropdownRef = useRef<HTMLDivElement>(null);

  // Update the coordinates of the duration dropdown
  const updateDurationCoords = () => {
    if (durationButtonRef.current) {
      const rect = durationButtonRef.current.getBoundingClientRect();
      setDurationCoords({
        top: rect.bottom + 4,
        left: rect.left,
        width: rect.width,
      });
    }
  };

  // Positioning and outside clicks for the portal select
  useEffect(() => {
    if (!isDurationOpen) return;
    updateDurationCoords();

    const handleScrollOrResize = () => {
      updateDurationCoords();
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        durationDropdownRef.current &&
        !durationDropdownRef.current.contains(e.target as Node) &&
        durationButtonRef.current &&
        !durationButtonRef.current.contains(e.target as Node)
      ) {
        setIsDurationOpen(false);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDurationOpen]);

  // Close on a click outside the modal
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      // Ignore clicks inside the portal dropdown
      if (durationDropdownRef.current && durationDropdownRef.current.contains(e.target as Node)) {
        return;
      }
      if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    if (!isOpen) return;
    // Listener added after the click that opened the modal (/sondage command picked with the mouse):
    // otherwise that same click, bubbling up to the document, closed it right away
    const timer = setTimeout(() => document.addEventListener('mousedown', handleOutsideClick));
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen, onClose]);

  // Reset the fields on open
  useEffect(() => {
    if (isOpen) {
      setQuestion('');
      setOptions([
        { id: '1', text: '' },
        { id: '2', text: '' },
      ]);
      setDurationHours(24);
      setAllowMultiple(false);
      setIsDurationOpen(false);
      setDurationCoords(null);
      setEmojiPickerTargetIndex(null);
    } else {
      setIsDurationOpen(false);
      setDurationCoords(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAddOption = () => {
    if (options.length < 10) {
      setOptions([...options, { id: String(Date.now() + Math.random()), text: '' }]);
    }
  };

  const handleRemoveOption = (index: number) => {
    if (options.length > 2) {
      setOptions(options.filter((_, i) => i !== index));
    }
  };

  const handleOptionChange = (index: number, text: string) => {
    const newOpts = [...options];
    newOpts[index] = { ...newOpts[index]!, text };
    setOptions(newOpts);
  };

  const handleEmojiSelect = (index: number, emoji: string) => {
    const newOpts = [...options];
    newOpts[index] = { ...newOpts[index]!, emoji };
    setOptions(newOpts);
    setEmojiPickerTargetIndex(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQuestion = question.trim();
    const validOptions = options.filter((o) => o.text.trim().length > 0);

    if (!cleanQuestion || validOptions.length < 2) return;

    const expiresAt = new Date(Date.now() + durationHours * 3600 * 1000).toISOString();

    const pollOptions: PollOption[] = validOptions.map((opt, idx) => ({
      id: `opt_${idx + 1}_${Date.now()}`,
      text: opt.text.trim(),
      emoji: opt.emoji,
      votes: [],
    }));

    const pollData: PollData = {
      question: cleanQuestion,
      options: pollOptions,
      allowMultiple,
      durationHours,
      expiresAt,
      closedAt: null,
    };

    onSubmit(pollData);
    onClose();
  };

  const selectedDurationLabel =
    DURATION_OPTIONS.find((d) => d.hours === durationHours)?.label || '24 heures';

  const isValid =
    question.trim().length > 0 && options.filter((o) => o.text.trim().length > 0).length >= 2;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#1a1d29] border border-[#2c3144] p-5 sm:p-7 shadow-2xl animate-modal-content text-white"
      >
        {/* Neon top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b]" />

        {/* Bouton fermer */}
        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition cursor-pointer"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00f59b] animate-pulse shadow-[0_0_8px_#00f59b]" />
            <span className="font-mono text-[10px] tracking-widest uppercase text-[#00f59b]">
              {t('createPollModal.modulePoll')}
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase">
            {t('createPollModal.createAPoll')}
          </h2>
          <p className="text-[#848796] text-xs mt-1">{t('createPollModal.setUpAQuickVote')}</p>
        </div>

        {/* Formulaire */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Question */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2]">
                {t('createPollModal.question')} <span className="text-[#00f59b]">*</span>
              </label>
              <span className="font-mono text-[10px] text-[#585b6a]">{question.length} / 300</span>
            </div>
            <input
              type="text"
              value={question}
              maxLength={300}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={t('createPollModal.whatQuestionDoYouWant')}
              className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
            />
          </div>

          {/* Answers */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2]">
                {t('createPollModal.answersMin2Max10')} <span className="text-[#00f59b]">*</span>
              </label>
              <span className="font-mono text-[10px] text-[#585b6a]">{options.length} / 10</span>
            </div>

            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={opt.id} className="relative flex items-center gap-2">
                  {/* Bouton Emoji Tech */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        setEmojiPickerTargetIndex(emojiPickerTargetIndex === idx ? null : idx)
                      }
                      title={t('createPollModal.pickAnEmoji')}
                      className="w-10 h-10 bg-[#1f2331] border border-[#2c3144] hover:border-[#00f59b] text-[#848796] hover:text-[#00f59b] flex items-center justify-center transition-all shrink-0 text-base cursor-pointer"
                    >
                      {opt.emoji ? opt.emoji : <Smile className="w-4 h-4" />}
                    </button>

                    {/* Popover Emojis */}
                    {emojiPickerTargetIndex === idx && (
                      <div className="absolute top-12 left-0 z-30 bg-[#141724] border border-[#2c3144] p-2 shadow-2xl flex items-center gap-1.5 flex-wrap w-[220px] animate-tooltip">
                        <div className="w-full pb-1 border-b border-[#2c3144]/60 mb-1 flex items-center justify-between">
                          <span className="text-[9px] font-mono uppercase tracking-wider text-[#5a5e72]">
                            {t('createPollModal.quickEmojis')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEmojiPickerTargetIndex(null)}
                            className="text-[#5a5e72] hover:text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => handleEmojiSelect(idx, em)}
                            className="w-8 h-8 hover:bg-[#00f59b]/15 border border-transparent hover:border-[#00f59b]/40 flex items-center justify-center text-lg transition-transform hover:scale-110 cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                        {opt.emoji && (
                          <button
                            type="button"
                            onClick={() => handleEmojiSelect(idx, '')}
                            className="w-full mt-1 py-1 text-[10px] font-mono uppercase text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition text-center cursor-pointer"
                          >
                            {t('createPollModal.removeTheEmoji')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Answer input */}
                  <div className="relative flex-1 flex items-center">
                    <span className="absolute left-3 text-[#585b6a] font-mono text-xs pointer-events-none">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <input
                      type="text"
                      value={opt.text}
                      maxLength={100}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                      placeholder={t('createPollModal.voteOption', { v1: idx + 1 })}
                      className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] pl-9 pr-3.5 py-2 text-sm text-white placeholder-[#585b6a] outline-none transition font-medium focus:ring-1 focus:ring-[#00f59b]"
                    />
                  </div>

                  {/* Bouton Supprimer */}
                  <button
                    type="button"
                    disabled={options.length <= 2}
                    onClick={() => handleRemoveOption(idx)}
                    title={
                      options.length <= 2
                        ? t('createPollModal.atLeast2AnswersAre')
                        : t('messageRow.delete')
                    }
                    className={`w-10 h-10 flex items-center justify-center border transition-colors shrink-0 ${
                      options.length <= 2
                        ? 'border-[#232736] text-[#3e4254] cursor-not-allowed bg-[#181a24]'
                        : 'border-[#2c3144] bg-[#1f2331] text-[#737686] hover:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add answer button */}
            {options.length < 10 && (
              <button
                type="button"
                onClick={handleAddOption}
                className="w-full mt-2 py-2 px-4 bg-[#1f2331]/60 hover:bg-[#1f2331] border border-dashed border-[#2c3144] hover:border-[#00f59b]/50 text-xs font-mono uppercase tracking-wider text-[#9ea1b2] hover:text-[#00f59b] flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#00f59b]" />
                <span>
                  {t('createPollModal.addAnAnswer')}
                  {options.length}/10)
                </span>
              </button>
            )}
          </div>

          {/* Duration, with the dropdown in an outer portal */}
          <div className="space-y-1.5">
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2]">
              {t('createPollModal.pollDuration')}
            </label>
            <button
              ref={durationButtonRef}
              type="button"
              onClick={() => {
                if (!isDurationOpen) {
                  updateDurationCoords();
                }
                setIsDurationOpen(!isDurationOpen);
              }}
              className={`w-full bg-[#1f2331] border px-3.5 py-2.5 text-sm text-white flex items-center justify-between transition cursor-pointer font-mono ${
                isDurationOpen
                  ? 'border-[#00f59b] shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
                  : 'border-[#2c3144] hover:border-[#00f59b]/60'
              }`}
            >
              <span className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#00f59b]" />
                <span className="text-white text-xs uppercase tracking-wider">
                  {selectedDurationLabel}
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#737686] transition-transform duration-200 ${isDurationOpen ? 'rotate-180 text-[#00f59b]' : ''}`}
              />
            </button>

            {/* Portal dropdown: shown on top of / outside the modal */}
            {isDurationOpen &&
              durationCoords &&
              createPortal(
                <div
                  ref={durationDropdownRef}
                  style={{
                    position: 'fixed',
                    top: durationCoords.top,
                    left: durationCoords.left,
                    width: durationCoords.width,
                    zIndex: 9999,
                  }}
                  className="bg-[#141724] border border-[#2c3144] shadow-[0_20px_50px_rgba(0,0,0,0.95),0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.15)] max-h-56 overflow-y-auto py-1 divide-y divide-[#2c3144]/30 animate-tooltip"
                >
                  {/* Small neon top accent */}
                  <div className="sticky top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent z-10" />
                  {DURATION_OPTIONS.map((d) => (
                    <button
                      key={d.hours}
                      type="button"
                      onClick={() => {
                        setDurationHours(d.hours);
                        setIsDurationOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 text-left text-xs font-mono uppercase tracking-wider flex items-center justify-between hover:bg-[#00f59b]/15 hover:text-[#00f59b] transition-colors cursor-pointer ${
                        durationHours === d.hours
                          ? 'text-[#00f59b] font-bold bg-[#00f59b]/10'
                          : 'text-[#848796]'
                      }`}
                    >
                      <span>{d.label}</span>
                      {durationHours === d.hours && <Check className="w-4 h-4 text-[#00f59b]" />}
                    </button>
                  ))}
                </div>,
                document.body,
              )}
          </div>

          {/* Allow multiple answers: box and text fully clickable */}
          <CyberCheckbox checked={allowMultiple} onChange={setAllowMultiple} className="pt-1 w-fit">
            <span className="font-mono text-xs uppercase tracking-wider text-[#9ea1b2] group-hover:text-white transition-colors">
              {t('createPollModal.allowSeveralAnswers')}
            </span>
          </CyberCheckbox>

          {/* Submit button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={!isValid}
              className="w-full clip-chamfer group relative flex items-center justify-center gap-2 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-sm tracking-wider uppercase py-3 transition-all duration-200 cursor-pointer disabled:opacity-40 disabled:pointer-events-none neon-glow"
            >
              <span>{t('createPollModal.publishThePoll')}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
