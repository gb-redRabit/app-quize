#!/usr/bin/env node
/**
 * Kontrakt API front↔back: każda literalna ścieżka wołana przez `apiClient`
 * musi mieć odpowiadającą trasę w backendzie. Skrypt jest statyczny — nie
 * uruchamia serwera ani bazy.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const BACKEND = path.join(ROOT, 'backend', 'src');
const FRONTEND = path.join(ROOT, 'frontend', 'src');

const METHOD_GROUP = {
  get: 'get',
  post: 'post',
  put: 'put',
  delete: 'delete',
  silentGet: 'get',
  silentPost: 'post',
  silentPut: 'put',
  silentDelete: 'delete',
};

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(js|vue)$/.test(entry.name)) files.push(full);
  }
  return files;
}

/** Mapa: zmienna routera → prefiks montowany w app.js. */
function routerPrefixes() {
  const appSource = fs.readFileSync(path.join(BACKEND, 'app.js'), 'utf8');
  const required = new Map();
  const requirePattern = /const\s+(\w+)\s*=\s*require\(["']\.\/routes\/([\w-]+)["']\)/g;
  for (const match of appSource.matchAll(requirePattern)) {
    required.set(match[1], match[2]);
  }

  const prefixes = new Map();
  const mountPattern = /app\.use\(\s*["'](\/api\/[^"']+)["']\s*,\s*(\w+)\s*\)/g;
  for (const match of appSource.matchAll(mountPattern)) {
    const file = required.get(match[2]);
    if (file) prefixes.set(file, match[1]);
  }
  return prefixes;
}

function routeRegex(routePath) {
  let pattern = routePath
    .replace(/:[A-Za-z0-9_]+\([^)]*\)/g, ':param')
    .replace(/:[A-Za-z0-9_]+/g, ':param')
    .replace(/\*/g, ':splat');
  pattern = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  pattern = pattern
    .replace(/:param/g, '[^/]+')
    .replace(/:splat/g, '.*');
  return new RegExp(`^${pattern}/?$`);
}

function backendRoutes() {
  const prefixes = routerPrefixes();
  const routes = [];

  for (const [file, prefix] of prefixes) {
    const source = fs.readFileSync(path.join(BACKEND, 'routes', `${file}.js`), 'utf8');
    const pattern = /router\.(get|post|put|delete)\(\s*["']([^"']+)["']/g;
    for (const match of source.matchAll(pattern)) {
      const fullPath = `${prefix}${match[2] === '/' ? '' : match[2]}`;
      routes.push({
        method: match[1],
        path: fullPath,
        regex: routeRegex(fullPath),
      });
    }
  }
  return routes;
}

function normalizeCall(raw) {
  const withoutQuery = raw.split('?')[0].split('#')[0];
  return withoutQuery.replace(/\$\{[^}]*\}/g, ':param');
}

function frontendCalls() {
  const calls = [];
  const pattern =
    /apiClient\.(get|post|put|delete|silentGet|silentPost|silentPut|silentDelete)\(\s*[`'"]([^`'"]+)[`'"]/g;

  for (const file of walk(FRONTEND)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(pattern)) {
      const raw = match[2];
      if (!raw.startsWith('/')) continue;
      calls.push({
        method: METHOD_GROUP[match[1]],
        path: normalizeCall(raw),
        file: path.relative(ROOT, file).split(path.sep).join('/'),
      });
    }
  }
  return calls;
}

function main() {
  const routes = backendRoutes();
  const calls = frontendCalls();
  const missing = [];

  for (const call of calls) {
    if (!call.path.startsWith('/api/')) {
      call.path = `/api${call.path}`;
    }
    const found = routes.some(
      (route) => route.method === call.method && route.regex.test(call.path)
    );
    if (!found) missing.push(call);
  }

  if (missing.length > 0) {
    console.error('Brak tras backendu dla wywołań frontendu:');
    for (const call of missing) {
      console.error(`- ${call.method.toUpperCase()} ${call.path} (${call.file})`);
    }
    process.exit(1);
  }

  console.log(
    `[contract] OK: ${calls.length} wywołań frontendu ma trasy w backendzie`
  );
}

if (require.main === module) main();

module.exports = { normalizeCall, routeRegex };
