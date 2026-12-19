import { CrawlScope, templatePath } from './crawl-scope';

describe('CrawlScope', () => {
  const base = 'https://shop.example.com/app';
  const admit = (scope: CrawlScope, path: string) =>
    scope.admit(new URL(path, base));

  it('admits each page once, whatever its query values or fragment', () => {
    const scope = new CrawlScope(base, 50);
    expect(admit(scope, '/list?page=1#top')).toBe(
      'https://shop.example.com/list?page=1',
    );
    expect(admit(scope, '/list/?page=2')).toBeNull();
    expect(admit(scope, '/list')).not.toBeNull();
    expect(admit(scope, '/#/cart')).not.toBeNull();
    expect(admit(scope, '/')).not.toBeNull();
  });

  it.each([
    'https://other.example.com/',
    'http://shop.example.com/',
    'https://shop.example.com:8443/',
    'https://user:pass@shop.example.com/',
    'mailto:me@example.com',
    '/report.PDF',
  ])('does not open %s', (url) => {
    expect(admit(new CrawlScope(base, 50), url)).toBeNull();
  });

  it.each([
    '/logout',
    '/users/sign_out',
    '/items/1/delete',
    '/items?do=remove',
    '/%64elete/1',
    '/cart/add-to-cart/5',
    '/#/logoff',
  ])('skips and lists the risky link %s', (path) => {
    const scope = new CrawlScope(base, 50);
    expect(admit(scope, path)).toBeNull();
    expect(scope.skippedLinks.size).toBe(1);
  });

  it.each(['/cancellation-policy', '/deleted-items', '/catalogue'])(
    'opens the harmless page %s',
    (path) => {
      expect(admit(new CrawlScope(base, 50), path)).not.toBeNull();
    },
  );

  it('opens only a few pages that differ by ID, and stops when full', () => {
    const scope = new CrawlScope(base, 4);
    const opened = [1, 2, 3, 4, 5].filter((id) => admit(scope, `/p/${id}`));
    expect(opened).toEqual([1, 2, 3]);
    expect(scope.full).toBe(false);
    expect(admit(scope, '/a')).not.toBeNull();
    expect(admit(scope, '/b')).toBeNull();
    expect(scope.full).toBe(true);
  });
});

describe('templatePath', () => {
  it.each([
    ['/users/42/orders', '/users/{id}/orders'],
    ['/u/3f2504e0-4f89-41d3-9a0c-0305e82c3301', '/u/{id}'],
    ['/u/507f1f77bcf86cd799439011', '/u/{id}'],
    ['/u/me@example.com', '/u/{id}'],
    ['/api/v2/products', '/api/v2/products'],
  ])('turns %s into %s', (path, expected) => {
    expect(templatePath(path)).toBe(expected);
  });
});
