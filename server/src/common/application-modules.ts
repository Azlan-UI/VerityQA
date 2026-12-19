import { ApplicationModule } from '../database/entities/requirement.enums';

/** Checked in order, so the more specific modules come first. */
const PATH_RULES: [ApplicationModule, RegExp][] = [
  [ApplicationModule.ADMIN, /\b(admin|administration|back[- ]?office)\b/i],
  [ApplicationModule.CHECKOUT, /\bcheckouts?\b/i],
  [ApplicationModule.SHOPPING_CART, /\b(carts?|baskets?|bag)\b/i],
  [ApplicationModule.PAYMENTS, /\b(payments?|billing|invoices?)\b/i],
  [ApplicationModule.ORDERS, /\borders?\b/i],
  [
    ApplicationModule.AUTHENTICATION,
    /\b(log[- ]?(in|out)|sign[- ]?(in|up|out)|register|registration|auth|password|forgot|reset)\b/i,
  ],
  [
    ApplicationModule.PROFILE_MANAGEMENT,
    /\b(profile|account|settings|preferences)\b/i,
  ],
  [ApplicationModule.USER_MANAGEMENT, /\b(users?|members?|customers?|team)\b/i],
  [
    ApplicationModule.PRODUCT_CATALOG,
    /\b(products?|catalog(ue)?|shop|store|categor(y|ies)|items?|books?)\b/i,
  ],
  [ApplicationModule.SEARCH, /\bsearch\b/i],
  [ApplicationModule.SUPPORT, /\b(contact|support|help|faq)\b/i],
];

/** Splits a path into words: /addToCart/{orderId} becomes "add To Cart". */
export const pathWords = (path: string) =>
  path
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_/.#]+/g, ' ');

/**
 * The module a page or endpoint probably belongs to, from its path and then
 * its title or summary. A guess for the developer to confirm.
 */
export function moduleForPath(
  path: string,
  label: string | null,
): ApplicationModule | null {
  const find = (text: string) =>
    PATH_RULES.find(([, pattern]) => pattern.test(text))?.[0];
  return find(pathWords(path)) ?? find(label ?? '') ?? null;
}
