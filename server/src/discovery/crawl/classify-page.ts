import { moduleForPath, pathWords } from '../../common/application-modules';
import type {
  PageElements,
  PageForm,
} from '../../database/entities/discovered-page.entity';

export const isLoginPath = (path: string) =>
  /\b(log[- ]?in|sign[- ]?in|auth|sso)\b/i.test(pathWords(path));

/** Guesses for the developer to confirm, not facts about the application. */
export function classifyPage(
  path: string,
  title: string | null,
  elements: PageElements,
): { pageType: string; moduleCandidate: string | null } {
  return {
    pageType: pageType(pathWords(path), elements),
    moduleCandidate: moduleForPath(path, title),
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
    const registers = /\b(register|registration|sign[- ]?up|join)\b/i.test(
      path,
    );
    return passwords > 1 || registers ? 'Registration' : 'Login';
  }
  if (forms.some((form) => form.fields.length > 0 && !isSearch(form))) {
    return 'Form';
  }
  return /\b(search|results)\b/i.test(path) ? 'Search' : 'Content';
}
