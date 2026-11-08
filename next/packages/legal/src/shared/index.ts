export const LEGAL_MODULE_ID = 'legal';

/** A legal page as the footer links show it. Pages with a `url` link out, the others open in a dialog. */
export interface LegalSection {
  id: string;
  label: string;
  version: string;
  url?: string;
}

export interface LegalSectionDetails extends LegalSection {
  content?: string;
  format: 'html' | 'markdown';
}
