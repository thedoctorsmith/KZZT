import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileText, ArrowLeft } from 'lucide-react';
import {
  LEGAL_DOCUMENTS,
  LEGAL_DOCUMENT_ORDER,
  legalEffectiveDate,
  type LegalBlock,
  type LegalDocId,
} from '../data/legal';
import { CyberCheckbox } from './CyberCheckbox';
import { ThemeLogo } from './ThemeLogo';
import { useTranslation } from 'react-i18next';

/**
 * Legal documents display (privacy policy, terms of service,
 * legal notice): as a modal in the app, as a public page on /confidentialite,
 * /conditions and /mentions-legales, and the sign-up acceptance box.
 */

// Fields the publisher still has to fill in are flagged in amber, so they are not forgotten.
const PLACEHOLDER_SPLIT = /(\[(?:À COMPLÉTER|TO FILL IN)[^\]]*\])/;
const PLACEHOLDER_MATCH = /^\[(?:À COMPLÉTER|TO FILL IN)[^\]]*\]$/;

function InlineText({ text }: { text: string }) {
  const parts = text.split(PLACEHOLDER_SPLIT);
  return (
    <>
      {parts.map((part, i) =>
        PLACEHOLDER_MATCH.test(part) ? (
          <mark
            key={i}
            className="bg-amber-500/15 text-amber-300 border border-amber-500/40 px-1 font-mono text-[11px]"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === 'string') {
    return (
      <p className="text-[13px] text-[#a1a4b6] leading-relaxed">
        <InlineText text={block} />
      </p>
    );
  }
  return (
    <ul className="space-y-1.5 pl-1">
      {block.list.map((item, i) => (
        <li key={i} className="flex gap-2 text-[13px] text-[#a1a4b6] leading-relaxed">
          <span className="text-[#00f59b] font-mono shrink-0">›</span>
          <span className="min-w-0">
            <InlineText text={item} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A document's content (title, date, sections). */
export function LegalDocumentBody({ docId }: { docId: LegalDocId }) {
  const { t } = useTranslation();
  const doc = LEGAL_DOCUMENTS[docId];
  return (
    <article className="space-y-6">
      <div>
        <h2 className="font-['Space_Grotesk'] font-bold text-xl sm:text-2xl text-white tracking-wide uppercase">
          {doc.title}
        </h2>
        <p className="font-mono text-[11px] text-[#717588] mt-1 uppercase tracking-wider">
          {t('legalDocuments.effective', { date: legalEffectiveDate() })}
        </p>
      </div>
      {doc.intro && (
        <div className="space-y-3">
          {doc.intro.map((block, i) => (
            <Block key={i} block={block} />
          ))}
        </div>
      )}
      {doc.sections.map((section, i) => (
        <section key={section.title} className="space-y-3">
          <h3 className="font-['Space_Grotesk'] text-sm font-bold text-white uppercase tracking-wider border-b border-[#262a39] pb-2">
            <span className="text-[#00f59b] font-mono mr-2">{String(i + 1).padStart(2, '0')}</span>
            {section.title}
          </h3>
          {section.blocks.map((block, j) => (
            <Block key={j} block={block} />
          ))}
        </section>
      ))}
    </article>
  );
}

const tabClass = (active: boolean) =>
  `px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider border transition cursor-pointer whitespace-nowrap ${
    active
      ? 'border-[#00f59b] text-[#00f59b] bg-[#00f59b]/10'
      : 'border-[#2c3144] text-[#717588] hover:text-white hover:border-[#00f59b]/50'
  }`;

interface LegalModalProps {
  isOpen: boolean;
  initialDoc?: LegalDocId;
  onClose: () => void;
}

/** Legal documents as an overlay (sign-up, settings, acceptance screen). */
export function LegalModal({ isOpen, initialDoc = 'conditions', onClose }: LegalModalProps) {
  const { t } = useTranslation();
  const [activeDoc, setActiveDoc] = useState<LegalDocId>(initialDoc);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) setActiveDoc(initialDoc);
  }, [isOpen, initialDoc]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [activeDoc]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={(e) => {
        // React events cross the portal: do not close the parent modal too
        e.stopPropagation();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={LEGAL_DOCUMENTS[activeDoc].title}
    >
      <div
        className="w-full max-w-3xl max-h-[calc(100vh-2rem)] flex flex-col bg-[#13151f] border border-[#262a39] border-t-2 border-t-[#00f59b] shadow-[0_0_50px_rgba(var(--theme-color-rgb,0,245,155),0.15)] text-left relative animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6 pb-4 border-b border-[#262a39]">
          <div className="min-w-0 space-y-3">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-[#00f59b] uppercase">
              <FileText className="w-3.5 h-3.5" />
              <span>{t('legalDocuments.legalDocuments')}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {LEGAL_DOCUMENT_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveDoc(id)}
                  className={tabClass(id === activeDoc)}
                >
                  {LEGAL_DOCUMENTS[id].shortTitle}
                </button>
              ))}
            </div>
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
        <div ref={scrollRef} className="overflow-y-auto p-5 sm:p-6">
          <LegalDocumentBody docId={activeDoc} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** A document's public page, reachable without an account (shareable links). */
export function LegalPage({ docId }: { docId: LegalDocId }) {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = `${LEGAL_DOCUMENTS[docId].title} · KZZT`;
    window.scrollTo({ top: 0 });
  }, [docId]);

  return (
    <div className="h-full w-full bg-[#141722] text-white overflow-y-auto">
      <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 p-1.5 border border-[#00f59b]/50 bg-[#00f59b]/10 flex items-center justify-center shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.25)]">
              <ThemeLogo className="w-full h-full object-contain" />
            </div>
            <span className="font-['Space_Grotesk'] font-bold text-2xl tracking-wider text-white leading-none">
              KZZT<span className="text-[#00f59b]">&gt;&gt;</span>
            </span>
          </a>
          <a
            href="/"
            className="flex items-center gap-1.5 font-mono text-xs text-[#717588] hover:text-[#00f59b] transition uppercase"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t('legalDocuments.backToKzzt')}
          </a>
        </div>

        <nav className="flex flex-wrap gap-2" aria-label={t('legalDocuments.legalDocuments2')}>
          {LEGAL_DOCUMENT_ORDER.map((id) => (
            <a key={id} href={LEGAL_DOCUMENTS[id].path} className={tabClass(id === docId)}>
              {LEGAL_DOCUMENTS[id].shortTitle}
            </a>
          ))}
        </nav>

        <div className="relative bg-[#1a1d29] border border-[#2c3144] p-5 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b]" />
          <LegalDocumentBody docId={docId} />
        </div>
      </div>
    </div>
  );
}

/** Discreet links to the three documents (sign-in screen footer, settings). */
export function LegalLinks({
  onOpen,
  className = '',
}: {
  onOpen: (doc: LegalDocId) => void;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] font-mono uppercase ${className}`}
    >
      {LEGAL_DOCUMENT_ORDER.map((id, i) => (
        <React.Fragment key={id}>
          {i > 0 && <span className="text-[#33374a]">//</span>}
          <button
            type="button"
            onClick={() => onOpen(id)}
            className="text-[#5f6377] hover:text-[#00f59b] transition cursor-pointer uppercase"
          >
            {LEGAL_DOCUMENTS[id].shortTitle}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
}

interface LegalConsentCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  onOpen: (doc: LegalDocId) => void;
}

/** Acceptance box for the terms and privacy policy (sign-up, acceptance). */
export function LegalConsentCheckbox({ checked, onChange, onOpen }: LegalConsentCheckboxProps) {
  const { t } = useTranslation();
  const linkClass = 'text-[#00f59b] hover:underline font-bold cursor-pointer';
  return (
    <CyberCheckbox
      checked={checked}
      onChange={onChange}
      required
      align="start"
      className={`p-3 bg-[#13151f] border transition-colors ${
        checked ? 'border-[#00f59b]/40' : 'border-[#262a39] hover:border-[#2e3449]'
      }`}
    >
      <span className="font-mono text-[11px] text-[#cfd2de] leading-relaxed">
        {t('legalDocuments.iAmAtLeast13')}{' '}
        <button
          type="button"
          className={linkClass}
          onClick={(e) => {
            e.preventDefault();
            onOpen('conditions');
          }}
        >
          {t('legalDocuments.termsOfUse')}
        </button>{' '}
        {t('legalDocuments.andThe')}{' '}
        <button
          type="button"
          className={linkClass}
          onClick={(e) => {
            e.preventDefault();
            onOpen('confidentialite');
          }}
        >
          {t('legalDocuments.privacyPolicy')}
        </button>
        .
      </span>
    </CyberCheckbox>
  );
}
