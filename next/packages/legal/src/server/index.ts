import { z } from 'zod';
import { ORPCError } from '@orpc/server';
import { defineModule, publicProcedure, type LyvelyPlatform } from '@lyvely/core/server';
import { LEGAL_MODULE_ID, type LegalSection, type LegalSectionDetails } from '../shared';

const page = z.object({
  label: z.string(),
  version: z.string(),
  /** Text of the page. Shown as HTML for `format: 'html'`, so it must come from a trusted source. */
  content: z.string().optional(),
  /** Link to the page elsewhere, instead of `content`. */
  url: z.url().optional(),
  format: z.enum(['html', 'markdown']).default('markdown'),
});

const legalConfig = z.object({
  /** Adds a "Powered by lyvely" link. */
  poweredBy: z.boolean().default(true),
  /** Pages by id, e.g. `imprint`. `locales` overrides a page per locale, e.g. `de`. */
  sections: z
    .record(z.string(), page.extend({ locales: z.record(z.string(), page).default({}) }))
    .default({}),
});

type LegalConfig = z.output<typeof legalConfig>;

const POWERED_BY: LegalSection = {
  id: 'powered-by',
  label: 'Powered by lyvely',
  url: 'https://www.lyvely.app',
  version: '1.0',
};

/** A page in the given locale, falling back to its language and then to the default. */
function localized(config: LegalConfig, id: string, locale = ''): LegalSectionDetails | undefined {
  const section = config.sections[id];
  if (!section) return undefined;
  const { locales, ...base } = section;
  const language = locale.split('-')[0] ?? '';
  return { id, ...base, ...(locales[locale.toLowerCase()] ?? locales[language]) };
}

function sections(config: LegalConfig, locale?: string): LegalSection[] {
  const result: LegalSection[] = Object.keys(config.sections).map((id) => {
    const { label, version, url } = localized(config, id, locale)!;
    return { id, label, version, url };
  });
  return config.poweredBy ? [...result, POWERED_BY] : result;
}

const configOf = (platform: LyvelyPlatform) =>
  platform.moduleConfig({ id: LEGAL_MODULE_ID, config: legalConfig });

/** The locale the client shows, e.g. `de`. */
const localeInput = z.object({ locale: z.string().max(10).optional() });

export const legalModule = defineModule({
  id: LEGAL_MODULE_ID,
  config: legalConfig,
  router: {
    sections: publicProcedure
      .input(localeInput)
      .handler(({ context, input }) => sections(configOf(context.platform), input.locale)),

    details: publicProcedure
      .input(localeInput.extend({ id: z.string().max(100) }))
      .handler(({ context, input }) => {
        const details = localized(configOf(context.platform), input.id, input.locale);
        if (!details) throw new ORPCError('NOT_FOUND', { message: 'Legal page not found' });
        return details;
      }),
  },
});
