import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export const ACCOUNT = {
  username: 'tester@shop.example.com',
  password: 'S3cret&pass "1"',
};
export const SESSION = 'session-cookie-value-123';
export const TOKEN = 'eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl';

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><title>${title}</title></head>
   <body><main>${body}</main></body></html>`;

const LOGIN = page(
  'Sign in',
  `<h1>Sign in</h1>
   <form action="/session" method="post">
     <label>Email <input name="email" type="email" required></label>
     <label>Password <input name="password" type="password" required></label>
     <button>Sign in</button></form>`,
);

const CART = page(
  'Your cart',
  `<h1>Your cart</h1><p id="state">2 items</p>
   <label>Quantity <select name="quantity"><option value="1">One</option>
     <option value="5">Five</option></select></label>
   <label><input type="checkbox" name="gift"> Gift wrap</label>
   <button disabled>Pay</button>
   <button id="update">Update</button>
   <a href="/help" target="_blank">Help</a>
   <script>
     console.error('Failed for password=${'hunter2'}');
     fetch('https://tracker.example.org/t').catch(() => {});
     document.getElementById('update').onclick = () => {
       const quantity = document.querySelector('select').value;
       const gift = document.querySelector('input').checked;
       setTimeout(() => {
         document.getElementById('state').textContent =
           quantity + ' items' + (gift ? ', wrapped' : '');
       }, 400);
     };
   </script>`,
);

export interface DemoShop {
  port: number;
  hits: string[];
  /** Requests to this path are cut off this many times. */
  drops: Map<string, number>;
  close: () => Promise<void>;
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req) body += String(chunk);
  return body;
}

/** An application with a sign-in, an API and some deliberate faults. */
export async function startDemoShop(): Promise<DemoShop> {
  const hits: string[] = [];
  const drops = new Map<string, number>();
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://shop.example.com');
    const route = `${req.method} ${pathname}`;
    hits.push(route);
    const left = drops.get(pathname) ?? 0;
    if (left > 0) {
      drops.set(pathname, left - 1);
      req.socket.destroy();
      return;
    }
    const send = (
      status: number,
      body: string | object,
      headers: Record<string, string> = {},
    ) => {
      const isText = typeof body === 'string';
      res.writeHead(status, {
        'content-type': isText ? 'text/html' : 'application/json',
        ...headers,
      });
      res.end(isText ? body : JSON.stringify(body));
    };
    const signedIn = req.headers.cookie?.includes(SESSION);
    void readBody(req).then((body) => {
      switch (route) {
        case 'GET /login':
          return send(200, LOGIN);
        case 'POST /session': {
          const form = new URLSearchParams(body);
          const ok =
            form.get('email') === ACCOUNT.username &&
            form.get('password') === ACCOUNT.password;
          return ok
            ? send(302, '', {
                location: '/cart',
                'set-cookie': `sid=${SESSION}; HttpOnly`,
              })
            : send(401, page('Sign in', '<h1>Wrong email or password</h1>'));
        }
        case 'GET /cart':
          return signedIn
            ? send(200, CART)
            : send(302, '', { location: '/login' });
        case 'GET /profile':
          return send(
            200,
            page('Profile', `<p>Password: ${ACCOUNT.password}</p>`),
          );
        case 'GET /help':
          return send(200, page('Help', '<h1>How can we help?</h1>'));
        case 'GET /poor':
          return send(
            200,
            page('Poor', '<h1>Poor</h1><img src="/x.png"><input name="q">'),
          );
        case 'GET /away':
          return send(302, '', {
            location: 'http://169.254.169.254/latest/meta-data',
          });
        case 'GET /second-time':
          if (hits.filter((hit) => hit === route).length < 2) return undefined;
          return send(200, page('Back', '<h1>Back again</h1>'));
        case 'GET /hang':
        case 'GET /api/hang':
          return undefined; // Never answers.
        case 'POST /api/login': {
          const { email, password } = JSON.parse(body) as Record<
            string,
            string
          >;
          return email === ACCOUNT.username && password === ACCOUNT.password
            ? send(200, { user: { email }, accessToken: TOKEN })
            : send(401, { error: 'Wrong email or password' });
        }
        case 'GET /api/cart':
          return req.headers.authorization === `Bearer ${TOKEN}`
            ? send(200, {
                items: [{ name: 'Lamp', quantity: 2 }],
                api_key: 'k-1234567890',
              })
            : send(401, { error: 'Sign in first' });
        case 'GET /api/moved':
          return send(301, '', { location: '/api/cart' });
        case 'GET /api/flaky':
          return send(200, { ok: true });
        default:
          return send(404, page('Not found', '<h1>Not found</h1>'));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    hits,
    drops,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
