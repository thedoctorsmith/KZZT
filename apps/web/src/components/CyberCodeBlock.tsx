import React, { useState, useMemo } from 'react';
import { Copy, Check, Download, ChevronDown, ChevronUp } from 'lucide-react';
import { LanguageIcon } from './LanguageIcon';
import { Tooltip } from './Tooltip';
import { detectCodeLanguage, tokenizeCodeToLines } from '../lib/cyberCodeMirror';
import { resolveCodeFileName, downloadTextFile } from '../lib/codeDownload';
import { JammedText } from './JammedText';
import { useTranslation } from 'react-i18next';

export interface CyberCodeBlockProps {
  code: string;
  language?: string;
  title?: string;
  className?: string;
  isJammed?: boolean;
}

export const CyberCodeBlock: React.FC<CyberCodeBlockProps> = ({
  code,
  language,
  title,
  className = '',
  isJammed = false,
}) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  // Language written after ```; otherwise guessed (empty: no colors)
  const cleanLang = useMemo(
    () => language?.toLowerCase().trim() || detectCodeLanguage(code),
    [language, code],
  );

  const tokenizedLines = useMemo(() => {
    return tokenizeCodeToLines(code, cleanLang);
  }, [code, cleanLang]);

  const lineCount = tokenizedLines.length;
  const isLong = lineCount > 14;
  const displayLines = isLong && !isExpanded ? tokenizedLines.slice(0, 14) : tokenizedLines;

  const fileName = useMemo(() => {
    return resolveCodeFileName(title, cleanLang);
  }, [title, cleanLang]);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Erreur copie presse-papier code:', err);
    }
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await downloadTextFile(code, cleanLang, title);
    } catch (err) {
      console.warn('Erreur téléchargement fichier code:', err);
    }
  };

  return (
    <div
      className={`my-2 rounded-xs border border-[#2f3b54] bg-[#171c28] overflow-hidden font-mono text-xs select-text transition-all duration-150 ${className}`}
    >
      {/* Header CyberDev */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#171c28] border-b border-[#2f3b54] select-none text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <LanguageIcon language={cleanLang || 'code'} mode="badge" className="w-5 h-5 shrink-0" />

          <span className="font-bold text-[#e0e0ff] tracking-wide truncate max-w-[220px] sm:max-w-xs">
            {isJammed ? t('cyberCodeBlock.scrambledSourceCode') : fileName}
          </span>
        </div>

        {/* Actions header */}
        <div className="flex items-center gap-1.5 shrink-0 text-[#8695b7]">
          <span className="text-[10px] text-[#8695b7] hidden sm:inline mr-1">
            {lineCount} {t('cyberCodeBlock.line')}
            {lineCount > 1 ? 's' : ''}
          </span>

          {!isJammed && (
            <>
              {/* Download / Save as button */}
              <Tooltip position="top" content={t('cyberCodeBlock.saveAs')} delay={80}>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="p-1.5 hover:text-white hover:bg-white/10 rounded-xs transition cursor-pointer"
                  title={t('cyberCodeBlock.saveAs')}
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </Tooltip>

              {/* Bouton Copier */}
              <Tooltip
                position="top"
                closeOnClick={false}
                content={copied ? t('selfDestructMessage.copied') : t('cyberCodeBlock.copyTheCode')}
                delay={80}
              >
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`flex items-center gap-1 px-2 py-1 rounded-xs transition cursor-pointer ${
                    copied
                      ? 'bg-[#00ffff]/20 text-[#00ffff] border border-[#00ffff]/40 font-bold'
                      : 'hover:text-white hover:bg-white/10 border border-transparent'
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#00ffff]" />
                      <span className="text-[10px]">{t('cyberCodeBlock.copied')}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span className="text-[10px]">{t('selfDestructMessage.copy')}</span>
                    </>
                  )}
                </button>
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {/* Code Editor Container (CyberDev Editor Background #1d2433) */}
      <div className="relative overflow-x-auto bg-[#1d2433] flex items-stretch">
        {/* Light scanlines when scrambled */}
        {isJammed && (
          <div className="absolute inset-0 bg-[linear-gradient(rgba(0,245,155,0.03)_1px,transparent_1px)] bg-[size:100%_4px] pointer-events-none z-10" />
        )}

        {/* Line number column */}
        <div className="py-2.5 px-2 bg-[#171c28] border-r border-[#2f3b54] text-[#8695b7] text-right select-none text-[11px] leading-5 shrink-0 min-w-[38px]">
          {displayLines.map((_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>

        {/* Code lines */}
        <div className="py-2.5 px-3.5 flex-1 min-w-0 font-mono text-[12px] leading-5 text-[#e0e0ff] whitespace-pre overflow-x-auto selection:bg-[#2f3b54] selection:text-white">
          {displayLines.map((lineTokens, lineIdx) => (
            <div key={lineIdx} className="hover:bg-[#2f3b54]/30 -mx-3.5 px-3.5 transition-colors">
              {isJammed ? (
                <JammedText
                  text={lineTokens.map((token) => token.text).join('')}
                  singleLine={true}
                  glow={false}
                  className="text-[11px]"
                />
              ) : lineTokens.length === 0 ? (
                <span>&nbsp;</span>
              ) : (
                lineTokens.map((token, tokenIdx) => (
                  <span key={tokenIdx} className={token.classes || 'text-[#e0e0ff]'}>
                    {token.text}
                  </span>
                ))
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Expanding footer when the code is long */}
      {isLong && (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="w-full py-1.5 px-3 bg-[#171c28] hover:bg-[#232a3b] border-t border-[#2f3b54] flex items-center justify-center gap-1.5 text-[10px] font-mono font-bold text-[#8695b7] hover:text-[#66ccff] transition cursor-pointer select-none"
        >
          {isExpanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>
                {t('cyberCodeBlock.collapseTheSnippet')}
                {lineCount} {t('cyberCodeBlock.lines')}
              </span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>
                {t('cyberCodeBlock.showAllTheCode')}
                {lineCount} {t('cyberCodeBlock.lines')}
              </span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
