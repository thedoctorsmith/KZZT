import { LEGAL_VERSION } from '@kzzt/shared';
import i18n from '../i18n';
import { LEGAL_DOCUMENTS_EN } from './legal.en';
import { LEGAL_DOCUMENTS_FR } from './legal.fr';
import type { LegalDocId, LegalDocument } from './legalPublisher';

export { LEGAL_PUBLISHER } from './legalPublisher';
export type { LegalBlock, LegalDocId, LegalDocument, LegalSection } from './legalPublisher';

/**
 * Legal documents in the interface language. The English version is a template and the
 * French one an example: each instance adapts them (publisher data in legalPublisher.ts).
 */
const current = () => (i18n.resolvedLanguage === 'fr' ? LEGAL_DOCUMENTS_FR : LEGAL_DOCUMENTS_EN);
export const LEGAL_DOCUMENTS = {
  get confidentialite() {
    return current().confidentialite;
  },
  get conditions() {
    return current().conditions;
  },
  get 'mentions-legales'() {
    return current()['mentions-legales'];
  },
} as Record<LegalDocId, LegalDocument>;

/** Date the current documents took effect (LEGAL_VERSION, YYYY-MM-DD), in the interface language. */
export function legalEffectiveDate(): string {
  const [year, month, day] = LEGAL_VERSION.split('-').map(Number);
  if (!year || !month || !day) return LEGAL_VERSION;
  return new Date(year, month - 1, day).toLocaleDateString(i18n.language, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export const LEGAL_DOCUMENT_ORDER: LegalDocId[] = [
  'conditions',
  'confidentialite',
  'mentions-legales',
];

/** Document matching the URL (/confidentialite, /conditions, /mentions-legales), otherwise null. */
export function getLegalDocFromPath(pathname: string): LegalDocId | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return LEGAL_DOCUMENT_ORDER.find((id) => LEGAL_DOCUMENTS[id].path === clean) ?? null;
}
