import HandleBars from 'handlebars';
import {
  RenderedEmail,
  TemplateDataMap,
  TemplateName,
} from './email.service.ts';
import { readFileSync } from 'node:fs';
import { Language } from '@hiveshelf/shared';

type TemplatePart = 'subject' | 'html' | 'text';
type CompiledTemplate = ReturnType<typeof HandleBars.compile>;

export class TemplateRenderer {
  private readonly cache = new Map<string, CompiledTemplate>();

  private load(
    name: TemplateName,
    part: TemplatePart,
    locale: Language,
  ): CompiledTemplate {
    // welcome keeps the old file structure
    const directory = name === 'welcome' ? name : `${name}/${locale}`;

    const key = `${directory}/${part}`;
    const cached = this.cache.get(key);

    if (cached) return cached;

    const fileUrl = new URL(
      `./templates/${directory}/${part}.hbs`,
      import.meta.url,
    );

    const source = readFileSync(fileUrl, 'utf8');

    const compiled = HandleBars.compile(source, {
      strict: true,
      noEscape: part !== 'html',
    });

    this.cache.set(key, compiled);

    return compiled;
  }

  render<T extends TemplateName>(
    name: T,
    data: TemplateDataMap[T],
    locale?: Language,
  ): RenderedEmail {
    const resolvedLocale = locale === 'en' ? 'en' : 'vi';

    return {
      subject: this.load(name, 'subject', resolvedLocale)(data).trim(),
      html: this.load(name, 'html', resolvedLocale)(data),
      text: this.load(name, 'text', resolvedLocale)(data),
    };
  }
}
