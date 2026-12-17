/**
 * Publisher information shared by KZZT's legal documents (legal.en.ts, legal.fr.ts):
 * filling it in once covers the three documents in both languages.
 * "[TO FILL IN …]" / "[À COMPLÉTER …]" values show in amber until replaced.
 * Any substantive change to the terms or the policy: change LEGAL_VERSION
 * (packages/shared/src/index.ts). Every user will then have to accept again.
 */

export const LEGAL_PUBLISHER = {
  /** Name of the individual or company name */
  name: '[TO FILL IN: publisher name]',
  /** Physical address, if the law of your country requires it; null = not published */
  address: null as string | null,
  /** BCE / VAT company number; null = individual without a number */
  companyNumber: null as string | null,
  /** Contact address: questions, GDPR requests, reports, authorities (DSA point of contact) */
  email: '[TO FILL IN: contact address]',
  /** Data protection authority people can complain to (name, address, website) */
  authority: '[TO FILL IN: competent data protection authority]',
  /** Minimum age to use the service (digital consent age in your country) */
  minimumAge: '[TO FILL IN: minimum age]',
  /** Governing law and competent courts */
  jurisdiction: '[TO FILL IN: governing law and competent courts]',
  /** Hosting provider: company, full address, website, country and data centre */
  hosting: '[TO FILL IN: hosting provider, address, website, country and data centre]',
  /** Service sending the e-mails (SMTP), with its country */
  mailProvider: '[TO FILL IN: e-mail sending provider and country]',
};

export const SERVICE_URL = typeof window !== 'undefined' ? window.location.origin : '';

export type LegalDocId = 'confidentialite' | 'conditions' | 'mentions-legales';
export type LegalBlock = string | { list: string[] };

export interface LegalSection {
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDocument {
  id: LegalDocId;
  path: string;
  title: string;
  shortTitle: string;
  intro?: LegalBlock[];
  sections: LegalSection[];
}
