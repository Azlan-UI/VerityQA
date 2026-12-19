import type {
  PageElements,
  PageForm,
} from '../../database/entities/discovered-page.entity';

/** Checked in order, against the path first and then the title. */
const MODULES: [string, RegExp][] = [
  ['Admin', /\b(admin|administration|backoffice)\b/i],
  ['Checkout', /\bcheckout\b/i],
  ['Shopping Cart', /\b(cart|basket|bag)\b/i],
  ['Payments', /\b(payments?|billing|invoices?)\b/i],
  ['Orders', /\borders?\b/i],
  [
    'Authentication',
    /\b(log[- ]?in|sign[- ]?(in|up)|register|registration|auth|password|forgot|reset)\b/i,
  ],
  ['Profile Management', /\b(profile|account|settings|preferences)\b/i],
  ['User Management', /\b(users?|members?|customers?|team)\b/i],
  [
    'Product Catalog',
    /\b(products?|catalog(ue)?|shop|store|categor(y|ies)|items?|books?)\b/i,
  ],
  ['Search', /\bsearch\b/i],
  ['Support', /\b(contact|support|help|faq)\b/i],
];

const words = (path: string) => path.replace(/[_/.#]+/g, ' ');

export const isLoginPath = (path: string) =>
  /\b(log-?in|sign-?in|auth|sso)\b/i.test(words(path));

/** Guesses for the developer to confirm, not facts about the application. */
export function classifyPage(
  path: string,
  title: string | null,
  elements: PageElements,
): { pageType: string; moduleCandidate: string | null } {
  const find = (text: string) =>
    MODULES.find(([, pattern]) => pattern.test(text))?.[0];
  return {
    pageType: pageType(words(path), elements),
    moduleCandidate: find(words(path)) ?? find(title ?? '') ?? null,
  };
}

const isSearch = (form: PageForm) =>
  form.method === 'GET' &&
  form.fields.some(
    ({ type, name }) =>
      type === 'search' || /^(q|s|query|search|keywords?)$/i.test(name ?? ''),
  );

function pageType(path: string, { forms, fields }: PageElements): string {
  const passwords = [...forms.flatMap((form) => form.fields), ...fields].filter(
    ({ type }) => type === 'password',
  ).length;
  if (passwords > 0) {
    const registers = /\b(register|registration|sign-?up|join)\b/i.test(path);
    return passwords > 1 || registers ? 'Registration' : 'Login';
  }
  if (forms.some((form) => form.fields.length > 0 && !isSearch(form))) {
    return 'Form';
  }
  return /\b(search|results)\b/i.test(path) ? 'Search' : 'Content';
}
