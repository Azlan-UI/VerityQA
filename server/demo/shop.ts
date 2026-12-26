import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

/** A name that no real DNS server answers for (RFC 6761). */
export const SHOP_HOST = 'demo-shop.test';
/** An account of the demo shop only. It opens nothing else. */
export const SHOPPER = {
  username: 'shopper@demo-shop.test',
  password: 'Demo-shopper-1',
};
/** The shop serves this file to prove who owns it. Not tracked by Git. */
export const OWNERSHIP_FILE = join(__dirname, 'ownership', 'verityqa.txt');

/** One search at a time, so about 25 a second before they start to wait. */
const SEARCH_MS = 40;

const PRODUCTS = [
  { id: 1, name: 'Desk lamp', price: 25 },
  { id: 2, name: 'Notebook', price: 5 },
  { id: 3, name: 'Coffee mug', price: 12 },
  { id: 4, name: 'Backpack', price: 60 },
];

const STYLE = `body{font:16px/1.5 system-ui,sans-serif;margin:0;color:#1d2433}
header{background:#1d2433;padding:12px 24px}header a{color:#fff;margin-right:16px}
main{max-width:720px;margin:24px auto;padding:0 24px}
label{display:block;margin:12px 0}input,select,button{font:inherit;padding:6px 10px}`;

const page = (title: string, body: string, script = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>${title}</title><style>${STYLE}</style></head>
<body><header><nav aria-label="Main"><a href="/">Home</a><a href="/products">Products</a>
<a href="/search">Search</a><a href="/cart">Cart</a><a href="/login">Sign in</a><a href="/help">Help</a></nav></header>
<main>${body}</main>${script && `<script>${script}</script>`}</body></html>`;

const LOGIN = (problem = '') =>
  page(
    'Sign in',
    `<h1>Sign in</h1>${problem && `<p role="alert">${problem}</p>`}
<form action="/session" method="post">
<label>Email <input name="email" type="email" required></label>
<label>Password <input name="password" type="password" required></label>
<button>Sign in</button></form>`,
  );

const CART = page(
  'Your cart',
  `<h1>Your cart</h1><p id="state">1 item: Desk lamp</p>
<label>Quantity <select id="quantity"><option>1</option><option>2</option><option>3</option></select></label>
<button id="update">Update cart</button><p>Total: <span id="total">$25</span></p>`,
  // Deliberate bug for the demo: the total ignores the quantity.
  `document.getElementById('update').onclick = () => {
  const quantity = document.getElementById('quantity').value;
  document.getElementById('state').textContent = quantity + ' items: Desk lamp';
};`,
);

async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req) {
    body += String(chunk);
    if (body.length > 10_000) throw new Error('Body is too long');
  }
  return body;
}

function parseJson(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? { ...value } : {};
  } catch {
    return {};
  }
}

export interface Shop {
  port: number;
  close: () => Promise<void>;
}

/** A small web shop with an API, for demonstrations on one computer. */
export async function startShop(
  port = 0,
  host = '127.0.0.1',
  /** What the ownership file says, if it is not a file on this computer. */
  ownership?: string,
): Promise<Shop> {
  const session = randomUUID();
  const token = randomUUID();
  let searchFreeAt = 0;

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${SHOP_HOST}`);
    const route = `${req.method} ${url.pathname}`;
    const send = (
      status: number,
      body: string | object,
      headers: Record<string, string> = {},
    ) => {
      const isText = typeof body === 'string';
      res.writeHead(status, {
        'content-type': isText
          ? 'text/html; charset=utf-8'
          : 'application/json',
        ...headers,
      });
      res.end(isText ? body : JSON.stringify(body));
    };
    const signedIn = req.headers.cookie?.includes(session) ?? false;
    const hasToken = req.headers.authorization === `Bearer ${token}`;
    const isShopper = (email: unknown, password: unknown) =>
      email === SHOPPER.username && password === SHOPPER.password;

    const respond = async (): Promise<void> => {
      const body = await readBody(req);
      const product = /^\/(?:api\/)?products\/(\d+)$/.exec(url.pathname);
      if (req.method === 'GET' && product) {
        const found = PRODUCTS.find(({ id }) => id === Number(product[1]));
        if (url.pathname.startsWith('/api/')) {
          return found
            ? send(200, found)
            : send(404, { error: 'No such product' });
        }
        return found
          ? send(
              200,
              page(found.name, `<h1>${found.name}</h1><p>$${found.price}</p>`),
            )
          : send(404, page('Not found', '<h1>Not found</h1>'));
      }
      switch (route) {
        case 'GET /':
          return send(
            200,
            page(
              'Demo shop',
              '<h1>Demo shop</h1><p>Everything for your desk.</p><p id="count"></p>',
              `fetch('/api/products').then((r) => r.json()).then((list) => {
  document.getElementById('count').textContent = list.length + ' products in stock';
});`,
            ),
          );
        case 'GET /products':
          return send(
            200,
            page(
              'Products',
              `<h1>Products</h1><ul>${PRODUCTS.map(
                ({ id, name, price }) =>
                  `<li><a href="/products/${id}">${name}</a> $${price}</li>`,
              ).join('')}</ul>`,
            ),
          );
        case 'GET /search':
          return send(
            200,
            page(
              'Search',
              `<h1>Search</h1><form id="form"><label>Product name <input name="q" type="search"></label>
<button>Search</button></form><ul id="results" aria-live="polite"></ul>`,
              `document.getElementById('form').onsubmit = async (event) => {
  event.preventDefault();
  const q = new FormData(event.target).get('q');
  const { items } = await (await fetch('/api/search?q=' + encodeURIComponent(q))).json();
  document.getElementById('results').replaceChildren(...items.map(({ name }) =>
    Object.assign(document.createElement('li'), { textContent: name })));
};`,
            ),
          );
        case 'GET /help':
          return send(
            200,
            // Deliberate bug for the demo: the field has no label.
            page(
              'Help',
              '<h1>How can we help?</h1><form><input name="question"><button>Ask</button></form>',
            ),
          );
        case 'GET /login':
          return send(200, LOGIN());
        case 'POST /session': {
          const form = new URLSearchParams(body);
          return isShopper(form.get('email'), form.get('password'))
            ? send(302, '', {
                location: '/cart',
                'set-cookie': `sid=${session}; HttpOnly; SameSite=Lax; Path=/`,
              })
            : send(401, LOGIN('Wrong email or password'));
        }
        case 'GET /cart':
          return signedIn
            ? send(200, CART)
            : send(302, '', { location: '/login' });
        case 'GET /.well-known/verityqa.txt': {
          const file =
            ownership ??
            (await readFile(OWNERSHIP_FILE, 'utf8').catch(() => null));
          return file === null
            ? send(404, 'Not found')
            : send(200, file, { 'content-type': 'text/plain' });
        }
        case 'POST /api/login': {
          const { email, password } = parseJson(body);
          return isShopper(email, password)
            ? send(200, { user: { email }, accessToken: token })
            : send(401, { error: 'Wrong email or password' });
        }
        case 'GET /api/products':
          return send(200, PRODUCTS);
        case 'GET /api/search': {
          const q = (url.searchParams.get('q') ?? '').toLowerCase();
          searchFreeAt = Math.max(searchFreeAt, Date.now()) + SEARCH_MS;
          await new Promise((resolve) =>
            setTimeout(resolve, searchFreeAt - Date.now()),
          );
          return send(200, {
            items: PRODUCTS.filter(({ name }) =>
              name.toLowerCase().includes(q),
            ),
          });
        }
        case 'GET /api/cart':
          return hasToken
            ? send(200, { items: [{ productId: 1, quantity: 1 }], total: 25 })
            : send(401, { error: 'Sign in first' });
        default:
          return url.pathname.startsWith('/api/')
            ? send(404, { error: 'Not found' })
            : send(404, page('Not found', '<h1>Not found</h1>'));
      }
    };
    respond().catch(() => req.socket.destroy());
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  return {
    port: (server.address() as AddressInfo).port,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
