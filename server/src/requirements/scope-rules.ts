import { ApplicationModule } from '../database/entities/requirement.enums';

/**
 * Words in a developer's text that mean a module is involved. Plain words
 * such as "products" or "users" are left out on purpose: they appear in
 * almost every requirement, so they say little about its scope.
 */
const TEXT_RULES: Record<ApplicationModule, RegExp> = {
  [ApplicationModule.AUTHENTICATION]:
    /\b(log(s|ged|ging)?[- ]?(in|out)|logins?|sign(s|ed|ing)?[- ]?(in|up|out)|regist(er|ers|ered|ering|ration)|passwords?|authenticat\w*|credentials)\b/gi,
  [ApplicationModule.USER_MANAGEMENT]:
    /\b(user (management|roles?|permissions?)|(manag|creat|add|edit|delet|remov|deactivat|disabl|invit)(e|es|ed|ing|s)?( (the|an?|new|other|existing))* (users?|team members?))\b/gi,
  [ApplicationModule.PROFILE_MANAGEMENT]:
    /\b(profiles?|account (settings|details|page)|preferences)\b/gi,
  [ApplicationModule.PRODUCT_CATALOG]:
    /\b(catalog(ue)?s?|product (lists?|listings?|details?|pages?)|categor(y|ies)|(brows|view|filter|sort)(e|es|ed|ing|s)?( (the|an?|all))* products?)\b/gi,
  [ApplicationModule.SEARCH]: /\bsearch(es|ed|ing)?\b/gi,
  [ApplicationModule.SHOPPING_CART]:
    /\b(carts?|baskets?|shopping bags?|to (the|their|my|your|an?) bag)\b/gi,
  [ApplicationModule.CHECKOUT]:
    /\b(check(s|ed|ing)?[- ]?outs?|plac(e|es|ed|ing) (an?|the|their|my|your) orders?)\b/gi,
  [ApplicationModule.PAYMENTS]:
    /\b(payments?|pay(s|ing)?|paid|(credit|debit) cards?|refund(s|ed|ing)?|invoices?|billing)\b/gi,
  [ApplicationModule.ORDERS]:
    /\b(order (history|status|details?|tracking|confirmations?|numbers?)|(an|their|my|your|past|previous|cancel|track|view) orders?)\b/gi,
  [ApplicationModule.ADMIN]:
    /\b(admins?|administrat(or|ors|ion)|back[- ]?office)\b/gi,
  [ApplicationModule.SUPPORT]:
    /\b(contact (form|us|page)|support (tickets?|requests?|pages?|forms?)|help (cent(er|re)|pages?)|faqs?)\b/gi,
};

export interface ImpliedModule {
  module: ApplicationModule;
  /** The developer's own words that led to this, in lower case. */
  phrases: string[];
}

/** Fixed rules, not AI, so the same text always gives the same answer. */
export function findImpliedModules(text: string): ImpliedModule[] {
  const plain = text.replace(/\s+/g, ' ');
  return Object.values(ApplicationModule).flatMap((module) => {
    const found = plain.match(TEXT_RULES[module]) ?? [];
    const phrases = [...new Set(found.map((phrase) => phrase.toLowerCase()))];
    return phrases.length > 0 ? [{ module, phrases }] : [];
  });
}

export interface RequestedScope {
  description: string;
  modules: ApplicationModule[];
  declinedModules: ApplicationModule[];
}

/** Implied modules that the developer has neither selected nor declined. */
export const findSuggestions = (scope: RequestedScope): ImpliedModule[] =>
  findImpliedModules(scope.description).filter(
    ({ module }) =>
      !scope.modules.includes(module) &&
      !scope.declinedModules.includes(module),
  );

/** Why this scope cannot be approved yet, or null if it can. */
export function approvalBlocker(scope: RequestedScope): string | null {
  const names = findSuggestions(scope).map(({ module }) => module);
  if (names.length > 0) {
    return `Add or leave out the suggested modules first: ${names.join(', ')}`;
  }
  if (scope.modules.length === 0) {
    return 'Select at least one module to test';
  }
  return null;
}
