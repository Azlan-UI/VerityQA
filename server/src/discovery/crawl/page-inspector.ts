import type { Page } from 'playwright';
import { cleanEvidence, redactUrl } from '../../common/evidence-cleaner';
import type {
  PageElements,
  PageField,
} from '../../database/entities/discovered-page.entity';

const MAX_LINKS = 200;

export interface InspectedPage {
  title: string | null;
  elements: PageElements;
  /** Every link on the page, before the stored list is shortened. */
  hrefs: string[];
}

/** Reads what is visible on the page. Clicks nothing and fills in nothing. */
export async function inspectPage(
  page: Page,
  origin: string,
): Promise<InspectedPage> {
  const raw = await page.evaluate(readPage);
  const text = (value: string | null, max = 200) =>
    cleanEvidence(value, max) ?? null;
  const texts = (values: string[]) => [
    ...new Set(values.flatMap((value) => text(value) ?? [])),
  ];
  const field = (value: PageField): PageField => ({
    label: text(value.label),
    name: text(value.name),
    type: text(value.type, 40) ?? 'text',
    required: value.required,
  });

  const links = new Map<string, PageElements['links'][number]>();
  for (const link of raw.links) {
    const url = parseHttp(link.href);
    if (!url || links.size >= MAX_LINKS) continue;
    const href = redactUrl(url).slice(0, 2048);
    if (links.has(href)) continue;
    links.set(href, {
      text: text(link.text) ?? '',
      url: href,
      external: url.origin !== origin,
    });
  }

  return {
    title: text(raw.title, 500),
    hrefs: raw.links.map(({ href }) => href),
    elements: {
      headings: raw.headings.flatMap((heading) => {
        const value = text(heading.text);
        return value ? [{ level: heading.level, text: value }] : [];
      }),
      links: [...links.values()],
      buttons: texts(raw.buttons),
      forms: raw.forms.map((form) => {
        const action = parseHttp(form.action);
        return {
          name: text(form.name),
          method: form.method.toUpperCase().slice(0, 10),
          action: action ? redactUrl(action).slice(0, 2048) : null,
          fields: form.fields.map(field),
          buttons: texts(form.buttons),
        };
      }),
      fields: raw.fields.map(field),
      landmarks: raw.landmarks.map(({ role, name }) => ({
        role: role.slice(0, 40),
        name: text(name),
      })),
    },
  };
}

function parseHttp(value: string | null): URL | null {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return /^https?:$/.test(url.protocol) ? url : null;
}

/** Runs inside the page, so it must not use anything from this file. */
function readPage() {
  const visible = (element: Element) =>
    element.checkVisibility({ visibilityProperty: true });
  const all = <T extends Element>(selector: string, root: ParentNode) =>
    [...root.querySelectorAll<T>(selector)].filter(visible);
  const textOf = (element: Element | null | undefined) =>
    (element as HTMLElement | null | undefined)?.innerText
      ?.replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500) || null;
  const nameOf = (element: Element) => {
    const ids = element.getAttribute('aria-labelledby')?.split(/\s+/) ?? [];
    const labelled = ids
      .map((id) => textOf(document.getElementById(id)))
      .filter(Boolean)
      .join(' ');
    return labelled || element.getAttribute('aria-label') || null;
  };

  type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  const BUTTONS =
    'button, [role="button"], input[type="submit"], input[type="button"], input[type="reset"], input[type="image"]';
  const buttonsIn = (root: ParentNode) =>
    all<HTMLElement>(BUTTONS, root)
      .map(
        (button) =>
          nameOf(button) ??
          (button instanceof HTMLInputElement
            ? button.value || button.alt
            : textOf(button)) ??
          button.title,
      )
      .filter(Boolean)
      .slice(0, 100);
  const fieldsOf = (controls: Control[]) =>
    controls
      .filter(
        (control) => !/^(hidden|submit|button|reset|image)$/.test(control.type),
      )
      .slice(0, 50)
      .map((control) => ({
        label:
          nameOf(control) ??
          textOf(control.labels?.[0]) ??
          control.getAttribute('placeholder'),
        name: control.name || control.id || null,
        type: control.type,
        required: control.required,
      }));
  const resolve = (url: string) => {
    try {
      return new URL(url, document.baseURI).href;
    } catch {
      return null;
    }
  };

  const controls = all<Control>('input, select, textarea', document);
  return {
    title: document.title || null,
    headings: all('h1, h2, h3, h4, h5, h6', document)
      .slice(0, 50)
      .map((heading) => ({
        level: Number(heading.tagName[1]),
        text: textOf(heading),
      })),
    // Links in closed menus are still part of the site.
    links: [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
      .slice(0, 2000)
      .map((link) => ({
        text: nameOf(link) ?? textOf(link) ?? link.title,
        href: link.href,
      })),
    buttons: buttonsIn(document),
    forms: all<HTMLFormElement>('form', document)
      .slice(0, 20)
      .map((form) => ({
        // Attributes, because a field called "name" hides the property.
        name: nameOf(form) ?? form.getAttribute('name'),
        method: form.getAttribute('method') ?? 'get',
        action: resolve(form.getAttribute('action') ?? ''),
        fields: fieldsOf(controls.filter((control) => control.form === form)),
        buttons: buttonsIn(form),
      })),
    fields: fieldsOf(controls.filter((control) => !control.form)),
    landmarks: all(
      'header, nav, main, aside, footer, [role="banner"], [role="navigation"], [role="main"], [role="complementary"], [role="contentinfo"], [role="search"]',
      document,
    )
      .slice(0, 30)
      .map((element) => ({
        role: element.getAttribute('role') ?? element.tagName.toLowerCase(),
        name: nameOf(element),
      })),
  };
}
