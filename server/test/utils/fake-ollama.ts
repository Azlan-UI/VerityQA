import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ChatCall {
  model: string;
  messages: { role: string; content: string }[];
  format: object;
  options: Record<string, number>;
}

/** A stand-in for Ollama, so tests do not need the model. */
export interface FakeOllama {
  url: string;
  calls: ChatCall[];
  models: string[];
  /** What the next requests answer. null never answers. */
  answer: (call: ChatCall) => string | null;
  /** Requests that were closed before they were answered. */
  aborted: number;
  close: () => Promise<void>;
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req) body += String(chunk);
  return body;
}

export async function startFakeOllama(model: string): Promise<FakeOllama> {
  const fake: FakeOllama = {
    url: '',
    calls: [],
    models: [model],
    answer: () => '{}',
    aborted: 0,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
  const server = createServer((req, res) => {
    if (req.url === '/api/tags') {
      res.end(
        JSON.stringify({ models: fake.models.map((name) => ({ name })) }),
      );
      return;
    }
    void readBody(req).then((body) => {
      const call = JSON.parse(body) as ChatCall;
      fake.calls.push(call);
      const answer = fake.answer(call);
      if (answer === null) {
        res.on('close', () => (fake.aborted += 1));
        return;
      }
      // Cut in odd places, as a real stream may be.
      const line = (content: string, done = false) =>
        `${JSON.stringify({ message: { role: 'assistant', content }, done })}\n`;
      const half = Math.ceil(answer.length / 2);
      const stream =
        line(answer.slice(0, half)) + line(answer.slice(half)) + line('', true);
      res.write(stream.slice(0, 25));
      setTimeout(() => res.end(stream.slice(25)), 20);
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return fake;
}
