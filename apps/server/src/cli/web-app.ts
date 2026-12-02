import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import type { Handler } from 'hono';

const CONTENT_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.map', 'application/json'],
]);

const IMMUTABLE_ASSETS = '/assets/';

export function webApp(distDir: string): Handler {
  const root = resolve(distDir);
  const indexFile = join(root, 'index.html');
  return (c) => {
    const file = fileInside(root, decodedPath(c.req.path)) ?? indexFile;
    if (!existsSync(file)) {
      return c.text('The web app is not built. Run: pnpm build:web', 404);
    }
    const cacheControl = c.req.path.startsWith(IMMUTABLE_ASSETS) ? 'public, max-age=31536000, immutable' : 'no-cache';
    return c.body(readFileSync(file), 200, {
      'content-type': CONTENT_TYPES.get(extname(file)) ?? 'application/octet-stream',
      'cache-control': cacheControl,
    });
  };
}

function fileInside(root: string, path: string): string | undefined {
  const file = resolve(root, `.${path}`);
  return file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile() ? file : undefined;
}

function decodedPath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return '/';
  }
}
