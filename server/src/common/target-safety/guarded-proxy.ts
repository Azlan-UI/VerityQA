import { Injectable } from '@nestjs/common';
import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { TargetGuardService } from './target-guard.service';

const CONNECT_TIMEOUT_MS = 15_000;
const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Opens a connection to addresses that have already been checked. */
@Injectable()
export class TargetConnector {
  connect(addresses: string[], port: number): net.Socket {
    return net.connect({
      host: 'checked-target',
      port,
      autoSelectFamily: true,
      lookup: (_host, _options, callback) =>
        callback(
          null,
          addresses.map((address) => ({ address, family: net.isIP(address) })),
        ),
    });
  }
}

export interface ProxyOptions {
  allowedHosts: string[];
  maxDownloadBytes: number;
  /** Refuses requests that could change data. */
  readOnly: boolean;
  onLimit: () => void;
}

/**
 * The only way to the network for a browser or client that contacts a target. Every connection is checked
 * against the allowed hosts and then made to the address that was checked, so
 * redirects and changed DNS answers cannot reach anything else.
 */
export class GuardedProxy {
  /** Why each blocked host was refused. */
  readonly blocked = new Map<string, string>();
  private readonly sockets = new Set<Duplex>();
  private readonly server = http.createServer();
  private downloaded = 0;

  private constructor(
    private readonly guard: TargetGuardService,
    private readonly connector: TargetConnector,
    private readonly options: ProxyOptions,
  ) {
    this.server.on('connection', (socket) => this.track(socket));
    this.server.on('connect', (req, client: Duplex, head: Buffer) => {
      void this.tunnel(req.url ?? '', client, head);
    });
    this.server.on('request', (req, res) => void this.forward(req, res));
    // WebSockets and other upgrades are not supported.
    this.server.on('upgrade', (_req, socket: Duplex) => socket.destroy());
  }

  static async start(
    guard: TargetGuardService,
    connector: TargetConnector,
    options: ProxyOptions,
  ): Promise<GuardedProxy> {
    const proxy = new GuardedProxy(guard, connector, options);
    await new Promise<void>((resolve, reject) => {
      proxy.server.once('error', reject);
      proxy.server.listen(0, '127.0.0.1', resolve);
    });
    return proxy;
  }

  get url(): string {
    const { port } = this.server.address() as net.AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    await new Promise((resolve) => this.server.close(resolve));
  }

  /** HTTPS: the content is encrypted, so only the host can be checked. */
  private async tunnel(
    authority: string,
    client: Duplex,
    head: Buffer,
  ): Promise<void> {
    const upstream = await this.open(`https://${authority}`);
    if (!upstream || client.destroyed) {
      upstream?.destroy();
      client.destroy();
      return;
    }
    client.on('close', () => upstream.destroy());
    upstream.on('close', () => client.destroy());
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    upstream.write(head);
    client.pipe(upstream).pipe(client);
  }

  /** Plain HTTP. A refused request gets no response rather than a fake one. */
  private async forward(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    const upstream =
      !this.options.readOnly || READ_ONLY.has(req.method ?? '')
        ? await this.open(req.url ?? '')
        : null;
    if (!upstream || res.destroyed) {
      upstream?.destroy();
      req.destroy();
      return;
    }
    const url = new URL(req.url ?? '');
    const headers: http.OutgoingHttpHeaders = {
      ...req.headers,
      host: url.host,
      connection: 'close',
    };
    delete headers['proxy-connection'];
    const request = http.request({
      method: req.method,
      path: url.pathname + url.search,
      headers,
      createConnection: () => upstream,
    });
    // The parser is listening by now, so data can flow again.
    request.on('socket', (socket) => socket.resume());
    request.on('error', () => res.destroy());
    request.on('response', (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.on('error', () => res.destroy());
      response.pipe(res);
    });
    res.on('close', () => upstream.destroy());
    req.pipe(request);
  }

  private async open(target: string): Promise<net.Socket | null> {
    if (this.downloaded > this.options.maxDownloadBytes) return null;
    let url: URL;
    let addresses: string[];
    try {
      ({ url, addresses } = await this.guard.assertAllowed(
        target,
        this.options.allowedHosts,
      ));
    } catch (error) {
      this.block(target, error);
      return null;
    }

    const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
    const socket = this.connector.connect(addresses, port);
    this.track(socket);
    socket.on('data', (chunk: Buffer) => this.count(chunk.length));
    // Attaching the counter starts the flow; hold data until it is piped.
    socket.pause();
    return new Promise((resolve) => {
      socket.setTimeout(CONNECT_TIMEOUT_MS, () => socket.destroy());
      socket.once('connect', () => {
        socket.setTimeout(0);
        resolve(socket);
      });
      socket.once('close', () => resolve(null));
    });
  }

  private count(bytes: number): void {
    const max = this.options.maxDownloadBytes;
    const wasWithin = this.downloaded <= max;
    this.downloaded += bytes;
    if (wasWithin && this.downloaded > max) this.options.onLimit();
  }

  private block(target: string, error: unknown): void {
    if (this.blocked.size >= 50 || !URL.canParse(target)) return;
    const reason = error instanceof Error ? error.message : 'Not allowed';
    this.blocked.set(new URL(target).hostname, reason);
  }

  private track(socket: Duplex): void {
    this.sockets.add(socket);
    socket.on('error', () => socket.destroy());
    socket.on('close', () => this.sockets.delete(socket));
  }
}
