import { moduleForPath } from './application-modules';

describe('moduleForPath', () => {
  it.each([
    ['/cart', 'Shopping Cart'],
    ['/api/carts/{id}/items', 'Shopping Cart'],
    ['/addToCart', 'Shopping Cart'],
    ['/admin/users', 'Admin'],
    ['/checkout/payment', 'Checkout'],
    ['/signIn', 'Authentication'],
    ['/users/login', 'Authentication'],
    ['/users/{orderId}', 'User Management'],
    ['/products', 'Product Catalog'],
    ['/about', null],
  ])('puts %s in %s', (path, module) => {
    expect(moduleForPath(path, null)).toBe(module);
  });

  it('uses the title only when the path says nothing', () => {
    expect(moduleForPath('/p/1', 'Your basket')).toBe('Shopping Cart');
    expect(moduleForPath('/login', 'Your basket')).toBe('Authentication');
  });
});
