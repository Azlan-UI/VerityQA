import { ApplicationModule as M } from '../database/entities/requirement.enums';
import {
  approvalBlocker,
  findImpliedModules,
  findSuggestions,
} from './scope-rules';

const CART_TEXT =
  'Test whether users can add products to their cart, update quantities and remove products.';
const implied = (text: string) =>
  findImpliedModules(text).map(({ module }) => module);

describe('findImpliedModules', () => {
  it('finds only Shopping Cart in the documented example', () => {
    expect(findImpliedModules(CART_TEXT)).toEqual([
      { module: M.SHOPPING_CART, phrases: ['cart'] },
    ]);
  });

  it.each([
    ['Users can log in with a valid password', [M.AUTHENTICATION]],
    ['A logged-in visitor pays by credit card', [M.AUTHENTICATION, M.PAYMENTS]],
    ['Customers check out and see their order history', [M.CHECKOUT, M.ORDERS]],
    ['An admin can deactivate a user', [M.USER_MANAGEMENT, M.ADMIN]],
    ['Visitors browse products and search', [M.PRODUCT_CATALOG, M.SEARCH]],
    ['Users can change their account settings', [M.PROFILE_MANAGEMENT]],
    ['The contact form rejects empty messages', [M.SUPPORT]],
  ])('reads "%s"', (text, modules) => {
    expect(implied(text).sort()).toEqual([...modules].sort());
  });

  it.each([
    'Click the button in order to open the menu',
    'Results appear in alphabetical order',
    'Users can open the home page and read the products',
    'The cartoon gallery loads quickly',
    'The page explains the payload format',
  ])('finds nothing in "%s"', (text) => {
    expect(implied(text)).toEqual([]);
  });

  it('matches across line breaks and lists each phrase once', () => {
    expect(findImpliedModules('Contact\n  us. CART, cart and basket.')).toEqual(
      [
        { module: M.SHOPPING_CART, phrases: ['cart', 'basket'] },
        { module: M.SUPPORT, phrases: ['contact us'] },
      ],
    );
  });

  it('gives the same answer every time', () => {
    expect(implied(CART_TEXT)).toEqual(implied(CART_TEXT));
  });
});

describe('the approval gate', () => {
  const scope = {
    description: CART_TEXT,
    modules: [M.AUTHENTICATION, M.CHECKOUT],
    declinedModules: [] as M[],
  };

  it('blocks approval until the suggested module is decided', () => {
    expect(findSuggestions(scope).map(({ module }) => module)).toEqual([
      M.SHOPPING_CART,
    ]);
    expect(approvalBlocker(scope)).toContain('Shopping Cart');
  });

  it('opens once the module is added or left out', () => {
    expect(
      approvalBlocker({
        ...scope,
        modules: [...scope.modules, M.SHOPPING_CART],
      }),
    ).toBeNull();
    expect(
      approvalBlocker({ ...scope, declinedModules: [M.SHOPPING_CART] }),
    ).toBeNull();
  });

  it('needs at least one module', () => {
    expect(
      approvalBlocker({
        ...scope,
        modules: [],
        declinedModules: [M.SHOPPING_CART],
      }),
    ).toContain('at least one module');
  });
});
