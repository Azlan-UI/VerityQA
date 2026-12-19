import http from 'node:http';
import type { AddressInfo } from 'node:net';

const page = (title: string, body: string) =>
  `<!doctype html><title>${title}</title><main>${body}</main>`;

const HOME = (port: number) => `
  <nav aria-label="Main">
    <a href="/products?page=1">Products</a><a href="/products?page=2">Page 2</a>
    <a href="/login">Sign in</a><a href="/register">Join</a>
    <a href="/account">Account</a><a href="/secret">Secret</a>
    <a href="/old">Old</a><a href="/away">Away</a><a href="/broken">Broken</a>
    <a href="/logout">Log out</a><a href="/cart?action=delete&id=1">Remove</a>
    <a href="/guide.pdf">Guide</a><a href="https://other.example.org/">Partner</a>
    <a href="/search?q=x&token=abc123">Search</a>
  </nav>
  <h1>Welcome</h1>
  <button onclick="fetch('/clicked', { method: 'POST' })">Subscribe</button>
  <script>
    fetch('/api/products?category=books&token=abc123');
    fetch('/api/orders/42');
    fetch('/api/users/alice', { headers: { authorization: 'Bearer abc123' } });
    fetch('/api/visits', { method: 'POST', body: '{"a":1}',
      headers: { 'content-type': 'application/json' } }).catch(() => {});
    navigator.sendBeacon('/beacon', 'x');
    fetch('http://127.0.0.1:${port}/internal').catch(() => {});
    fetch('https://tracker.example.org/t').catch(() => {});
    new WebSocket('ws://shop.example.com/socket');
  </script>`;

const PAGES: Record<string, string> = {
  '/products': page(
    'All products',
    `<h1>Products</h1>${[1, 2, 3, 4, 5]
      .map((id) => `<a href="/products/${id}">Product ${id}</a>`)
      .join('')}`,
  ),
  '/login': page(
    'Sign in',
    `<form action="/session" method="post">
      <label>Email <input name="email" type="email" required value="me@x.com"></label>
      <input name="password" type="password" placeholder="Password">
      <input type="hidden" name="csrf" value="abc123">
      <button>Sign in</button></form>`,
  ),
  '/register': page(
    'Join',
    `<form id="f" action="/users" method="post"><input name="password" type="password"></form>
     <script>document.getElementById('f').submit()</script>`,
  ),
  '/search': page('Search', `<form><input name="q" type="search"></form>`),
  '/hidden-page': page('Only in the sitemap', ''),
};

export interface TestSite {
  port: number;
  /** Every request that reached the site, as "METHOD path". */
  hits: string[];
  close: () => Promise<void>;
}

/** A small shop that records everything the crawler sends to it. */
export async function startTestSite(): Promise<TestSite> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://shop.example.com');
    hits.push(`${req.method} ${url.pathname}`);
    const send = (status: number, body = '', type = 'text/html') => {
      res.writeHead(status, { 'content-type': type });
      res.end(body);
    };
    const redirect = (location: string) => {
      res.writeHead(302, { location });
      res.end();
    };
    if (url.pathname === '/') {
      const { port } = server.address() as AddressInfo;
      return send(200, page('Test shop', HOME(port)));
    }
    if (url.pathname.startsWith('/api/')) {
      return send(200, '{"password":"abc123"}', 'application/json');
    }
    if (url.pathname.startsWith('/products/')) {
      return send(200, page('Product', '<h1>Product</h1>'));
    }
    if (PAGES[url.pathname]) return send(200, PAGES[url.pathname]);
    switch (url.pathname) {
      case '/account':
        return redirect('/login');
      case '/old':
        return redirect('/products');
      case '/away':
        return redirect('http://169.254.169.254/latest/meta-data');
      case '/secret':
        return send(403, 'No');
      case '/broken':
        return send(500, 'Error');
      case '/sitemap.xml':
        return send(
          200,
          '<urlset><url><loc>http://shop.example.com/hidden-page</loc></url><url><loc>http://other.example.org/x</loc></url></urlset>',
          'application/xml',
        );
      case '/slow':
        return; // Never answers.
      default:
        return send(404, 'Not found');
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    hits,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
