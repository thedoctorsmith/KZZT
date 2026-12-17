import React, { useState, useEffect, useRef } from 'react';
import { Flame, Eye, ShieldAlert, Copy, Check } from 'lucide-react';
import { PowerGlitch } from 'powerglitch';
import type { SelfDestructData } from '@kzzt/shared';
import { Tooltip } from './Tooltip';
import { useTranslation } from 'react-i18next';

interface SelfDestructMessageProps {
  selfDestruct: SelfDestructData;
  /** Message you sent: readable, no button, with the read status */
  isOwn?: boolean;
  /** Private message (only one possible reader) */
  isDirect?: boolean;
  textContent?: string;
  isDissolving?: boolean;
  onReveal: () => void;
  onDissolved: () => void;
  textNode?: React.ReactNode;
  attachmentsNode?: React.ReactNode;
  children?: React.ReactNode;
}

export const SelfDestructMessage: React.FC<SelfDestructMessageProps> = ({
  selfDestruct,
  isOwn = false,
  isDirect = false,
  textContent,
  isDissolving = false,
  onReveal,
  onDissolved,
  textNode,
  attachmentsNode,
  children,
}) => {
  const { t } = useTranslation();
  const [localDissolving, setLocalDissolving] = useState(isDissolving);
  const [copied, setCopied] = useState(false);
  const glitchRef = useRef<HTMLDivElement>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    if (!selfDestruct.revealedAt || !selfDestruct.expiresAt) {
      return selfDestruct.duration || 10;
    }
    const diff = Math.max(
      0,
      Math.ceil((new Date(selfDestruct.expiresAt).getTime() - Date.now()) / 1000),
    );
    return diff;
  });

  const dissolvedCalledRef = useRef(false);

  const handleCopyText = async (e: React.MouseEvent) => {
    if (!textContent || !textContent.trim()) return;
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Erreur copie presse-papier:', err);
    }
  };

  useEffect(() => {
    if (isDissolving && !localDissolving) {
      setLocalDissolving(true);
    }
  }, [isDissolving, localDissolving]);

  // Live countdown once the message is decrypted
  useEffect(() => {
    if (!selfDestruct.revealedAt || !selfDestruct.expiresAt) return;

    function updateTimer() {
      const expiresAtMs = new Date(selfDestruct.expiresAt!).getTime();
      const nowMs = Date.now();
      const diffSec = Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));

      setRemainingSeconds(diffSec);

      if (diffSec <= 0 && !localDissolving) {
        setLocalDissolving(true);
      }
    }

    updateTimer();
    const interval = setInterval(updateTimer, 200);

    return () => clearInterval(interval);
  }, [selfDestruct.revealedAt, selfDestruct.expiresAt, localDissolving]);

  // Trigger the 1 s PowerGlitch animation, then disappear
  useEffect(() => {
    if (localDissolving && !dissolvedCalledRef.current) {
      dissolvedCalledRef.current = true;

      if (glitchRef.current) {
        try {
          PowerGlitch.glitch(glitchRef.current, {
            playMode: 'always',
            createContainers: true,
            hideOverflow: false,
            timing: {
              duration: 900,
              iterations: 1,
            },
            glitchTimeSpan: {
              start: 0,
              end: 1,
            },
            shake: {
              velocity: 24,
              amplitudeX: 0.35,
              amplitudeY: 0.2,
            },
            slice: {
              count: 14,
              velocity: 24,
              minHeight: 0.04,
              maxHeight: 0.28,
              hueRotate: true,
            },
          });
        } catch (e) {
          console.debug('PowerGlitch glitch trigger:', e);
        }
      }

      const timer = setTimeout(() => {
        onDissolved();
      }, 1000);

      return () => clearTimeout(timer);
    }
  }, [localDissolving, onDissolved]);

  const isRevealed = !!selfDestruct.revealedAt;
  const duration = selfDestruct.duration || 10;
  const percentRemaining = Math.min(100, Math.max(0, (remainingSeconds / duration) * 100));
  const isUrgent = remainingSeconds <= 3;
  const readCount = selfDestruct.readCount ?? 0;

  return (
    <div
      className={`relative transition-all duration-300 ${
        localDissolving ? 'animate-powerglitch-vanish' : ''
      }`}
    >
      {/* Case 0: your own message (never masked, you never trigger it yourself) */}
      {isOwn && !localDissolving ? (
        <div className="space-y-1.5 my-1">
          <div className="p-2 rounded-xs border bg-amber-500/10 border-amber-500/35 flex items-center justify-between gap-2 font-mono text-[11px] uppercase font-bold tracking-wider">
            <div className="flex items-center gap-2 text-amber-300">
              <Flame className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                {t('selfDestructMessage.ephemeral')} {duration}s
              </span>
            </div>
            <span className={readCount > 0 ? 'text-amber-300' : 'text-[#8e92a4]'}>
              {readCount === 0
                ? t('selfDestructMessage.notReadYet')
                : isDirect
                  ? t('selfDestructMessage.read')
                  : t('selfDestructMessage.readBy', { readCount })}
            </span>
          </div>
          <div>
            {textNode}
            {attachmentsNode}
            {children}
          </div>
        </div>
      ) : /* Case 1: message self-destructing (1 s glitch animation) */
      localDissolving ? (
        <div className="space-y-1.5 my-1">
          {/* Purge alert banner */}
          <div className="p-2.5 rounded-xs border bg-rose-950/70 border-rose-500 shadow-[0_0_22px_rgba(244,63,94,0.55)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs">
              <Flame className="w-4 h-4 text-rose-400 animate-bounce" />
              <span className="font-['Space_Grotesk'] font-bold tracking-wider text-xs uppercase text-rose-300">
                {t('selfDestructMessage.messageSelfDestructing')}
              </span>
            </div>
            <span className="font-mono text-[10px] font-black text-white bg-rose-500/40 border border-rose-500 px-2 py-0.5 rounded-xs animate-pulse">
              00:00s
            </span>
          </div>

          {/* Box holding the glitched message */}
          <div className="relative">
            <div
              ref={glitchRef}
              className="cyber-glitch-active relative p-2.5 rounded-xs border border-rose-500/50 bg-[#12141f]/95 shadow-[0_0_15px_rgba(244,63,94,0.3)]"
            >
              {textNode}
              {attachmentsNode}
              {children}
            </div>
          </div>
        </div>
      ) : !isRevealed ? (
        /* Case 2: message NOT decrypted */
        <div className="space-y-2 my-1">
          {/* Decryption banner */}
          <div className="p-3 bg-[#161925]/95 border border-amber-500/40 rounded-xs flex flex-wrap items-center justify-between gap-3 shadow-[0_0_16px_rgba(245,158,11,0.18)]">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xs bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0 shadow-[0_0_8px_rgba(245,158,11,0.3)]">
                <ShieldAlert className="w-4 h-4 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-['Space_Grotesk'] font-bold text-xs uppercase text-amber-400 tracking-wider">
                    {t('selfDestructMessage.ephemeralTransmission')}
                  </span>
                  <span className="font-mono text-[10px] px-1.5 py-0.2 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-xs font-bold">
                    {duration}s
                  </span>
                </div>
                <p className="font-mono text-[11px] text-[#8e92a4] mt-0.5">
                  {t('selfDestructMessage.thisMessageIsHiddenAnd')} {duration}
                  {t('selfDestructMessage.sAfterOpening')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onReveal}
              className="clip-chamfer-sm px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wide transition-all shadow-[0_0_12px_rgba(245,158,11,0.3)] hover:shadow-[0_0_20px_rgba(245,158,11,0.6)] cursor-pointer flex items-center gap-2 shrink-0 touch-manipulation hover:scale-102 active:scale-98"
            >
              <Eye className="w-4 h-4" />
              <span>{t('selfDestructMessage.decryptTheMessage')}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Case 3: message DECRYPTED (normal display with an active countdown) */
        <div className="space-y-1.5 my-1">
          {/* Active countdown bar */}
          <div
            className={`p-2 rounded-xs border transition-colors ${
              isUrgent
                ? 'bg-rose-500/15 border-rose-500/50 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                : 'bg-amber-500/10 border-amber-500/35 shadow-[0_0_10px_rgba(245,158,11,0.15)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2 font-mono text-xs">
                <Flame
                  className={`w-4 h-4 shrink-0 ${
                    isUrgent ? 'text-rose-400 animate-bounce' : 'text-amber-400 animate-pulse'
                  }`}
                />
                <span
                  className={`font-bold tracking-wider text-[11px] uppercase ${
                    isUrgent ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  {t('selfDestructMessage.selfDestructIn')}
                </span>
                <span
                  className={`font-mono font-black text-xs sm:text-sm tracking-widest px-1.5 py-0.5 rounded-xs border ${
                    isUrgent
                      ? 'text-white bg-rose-500/30 border-rose-500/60 animate-pulse'
                      : 'text-white bg-amber-500/25 border-amber-500/50'
                  }`}
                >
                  00:{String(remainingSeconds).padStart(2, '0')}s
                </span>
              </div>
              <span
                className={`text-[10px] font-mono uppercase font-bold tracking-wider ${
                  isUrgent ? 'text-rose-400' : 'text-amber-400/80'
                }`}
              >
                {t('selfDestructMessage.ephemeral2')}
              </span>
            </div>

            {/* Smooth progress bar */}
            <div className="w-full h-1 bg-[#12141f] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ease-linear ${
                  isUrgent
                    ? 'bg-gradient-to-r from-rose-500 to-amber-500'
                    : 'bg-gradient-to-r from-amber-500 to-emerald-400'
                }`}
                style={{ width: `${percentRemaining}%` }}
              />
            </div>
          </div>

          {/* Contenu lisible */}
          <div className="animate-in fade-in duration-200">
            {textNode &&
              (textContent ? (
                <Tooltip
                  content={
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#00f59b]" />
                          <span className="text-[#00f59b] font-bold">
                            {t('selfDestructMessage.copied')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#a6abc0]" />
                          <span>{t('selfDestructMessage.copy')}</span>
                        </>
                      )}
                    </div>
                  }
                  position="top"
                  delay={40}
                  closeOnClick={false}
                >
                  <div
                    onClick={handleCopyText}
                    className="cursor-pointer inline-block max-w-full rounded-xs transition-colors hover:bg-white/[0.04] p-1 -m-1"
                  >
                    {textNode}
                  </div>
                </Tooltip>
              ) : (
                textNode
              ))}

            {attachmentsNode}
            {children}
          </div>
        </div>
      )}
    </div>
  );
};
