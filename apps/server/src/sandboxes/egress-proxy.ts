import { createServer, request as httpRequest } from 'node:http';
import type { Server } from 'node:http';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';

const REFUSED = 'HTTP/1.1 403 Forbidden\r\ncontent-type: text/plain\r\n\r\nThe sandbox of Devyard does not allow this host.\n';

export function allowedHost(host: string, allowed: string[]): boolean {
  const name = host.toLowerCase().replace(/\.$/, '');
  return allowed.some((pattern) => {
    const wanted = pattern.toLowerCase();
    return wanted.startsWith('*.') ? name.endsWith(wanted.slice(1)) : name === wanted;
  });
}

function hostAndPort(target: string, defaultPort: number): { host: string; port: number } {
  const at = target.lastIndexOf(':');
  const host = (at > 0 ? target.slice(0, at) : target).replace(/^\[|\]$/g, '');
  const port = at > 0 ? Number(target.slice(at + 1)) : defaultPort;
  return { host, port: Number.isInteger(port) && port > 0 ? port : defaultPort };
}

export function egressProxy(allowed: string[]): Server {
  const server = createServer((incoming, outgoing) => {
    let url: URL;
    try {
      url = new URL(incoming.url ?? '');
    } catch {
      outgoing.writeHead(400).end('The sandbox proxy takes absolute URLs only.\n');
      return;
    }
    if (url.protocol !== 'http:' || !allowedHost(url.hostname, allowed)) {
      outgoing.writeHead(403, { 'content-type': 'text/plain' }).end('The sandbox of Devyard does not allow this host.\n');
      return;
    }
    const forwarded = httpRequest(
      {
        host: url.hostname,
        port: url.port === '' ? 80 : Number(url.port),
        path: `${url.pathname}${url.search}`,
        method: incoming.method,
        headers: incoming.headers,
      },
      (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(outgoing);
      },
    );
    forwarded.on('error', () => outgoing.writeHead(502).end());
    incoming.pipe(forwarded);
  });
  server.on('connect', (incoming, client, head) => {
    const { host, port } = hostAndPort(incoming.url ?? '', 443);
    if (!allowedHost(host, allowed)) {
      client.end(REFUSED);
      return;
    }
    const upstream = connect(port, host, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on('error', () => client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'));
    client.on('error', () => upstream.destroy());
  });
  return server;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [port = '3128', ...allowed] = process.argv.slice(2);
  egressProxy(allowed).listen(Number(port), '0.0.0.0');
}
