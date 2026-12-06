import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import type { Request, Response } from 'express';

const execFileAsync = promisify(execFile);

const ROOT_DIR = process.cwd();
const PORT = Number(process.env.PORT) || 3000;
const BUILDA_BIN = path.join(ROOT_DIR, '.builda-agent', 'builda');
const TEMP_ROOT = path.join(ROOT_DIR, '.builda-temp');

function ensureBuildaExecutable(): boolean {
  if (!fs.existsSync(BUILDA_BIN)) {
    return false;
  }
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(BUILDA_BIN, 0o755);
    } catch {
      // Ignore chmod error if already executable
    }
  }
  return true;
}

async function runCli(
  command: string,
  args: string[],
  timeoutMs = 120000
): Promise<{ ok: boolean; stdout: string; stderr: string; code: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: ROOT_DIR,
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout ?? '', stderr: stderr ?? '', code: 0 };
  } catch (err: unknown) {
    const e = err as {
      stdout?: string;
      stderr?: string;
      message?: string;
      code?: number | string;
    };
    return {
      ok: false,
      stdout: e.stdout ?? '',
      stderr: (e.stderr ?? '') || (e.message ?? 'Command execution failed'),
      code: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

function parseKeyValues(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex > 0) {
      const key = line.slice(0, eqIndex).trim();
      const val = line.slice(eqIndex + 1).trim();
      result[key] = val;
    }
  }
  return result;
}

function getFileSize(filePath: string): number | null {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() ? stat.size : null;
  } catch {
    return null;
  }
}

function sanitizeManifest(
  raw: unknown,
  fallbackOrientation: string = 'landscape'
): Record<string, unknown> {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawName = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'forja-game';
  const safeSlug =
    rawName
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'forja-game';
  const displayName =
    typeof obj.displayName === 'string' && obj.displayName.trim()
      ? obj.displayName.trim().slice(0, 64)
      : 'Forja Game';
  const description =
    typeof obj.description === 'string' ? obj.description.slice(0, 500) : '';
  const orientation =
    obj.orientation === 'portrait' || obj.orientation === 'landscape'
      ? obj.orientation
      : fallbackOrientation === 'portrait'
      ? 'portrait'
      : 'landscape';

  return {
    $schema: 'https://ai.builda.game/agent/manifest.schema.json',
    name: safeSlug,
    displayName,
    version: typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '1.0.0',
    description: description || '2D game built with Forja.',
    engine: 'h5',
    category: 'sandBox',
    orientation,
    minChromeMajor: 81,
    minIOSMajor: 15,
    languages: ['en', 'es'],
  };
}

async function packageProjectBundle(
  html: string,
  projectJson: string | undefined,
  manifestRaw: unknown
): Promise<{
  ok: boolean;
  zipName: string;
  zipPath: string;
  manifestPath: string;
  bundleBytes: number | null;
  logs: string[];
}> {
  const logs: string[] = [];
  const gameDistDir = path.join(TEMP_ROOT, 'game-dist');
  const zipName = 'builda-game.zip';
  const zipPath = path.join(ROOT_DIR, zipName);
  const manifestPath = path.join(TEMP_ROOT, 'builda.game.publish.json');

  fs.rmSync(gameDistDir, { recursive: true, force: true });
  fs.mkdirSync(gameDistDir, { recursive: true });

  fs.writeFileSync(path.join(gameDistDir, 'index.html'), html, 'utf8');
  if (typeof projectJson === 'string' && projectJson.trim()) {
    fs.writeFileSync(path.join(gameDistDir, 'forja-project.json'), projectJson, 'utf8');
  }

  const manifest = sanitizeManifest(manifestRaw);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  logs.push('[1/3] Prepared standalone H5 game files in .builda-temp/game-dist');

  const zipRes = await runCli('python3', ['scripts/zip-dist.py', gameDistDir, zipPath]);
  if (zipRes.stdout.trim()) logs.push(zipRes.stdout.trim());
  if (zipRes.stderr.trim()) logs.push(zipRes.stderr.trim());
  if (!zipRes.ok) {
    return { ok: false, zipName, zipPath, manifestPath, bundleBytes: null, logs };
  }

  logs.push('[2/3] Running ./.builda-agent/builda bundle-check builda-game.zip');
  const checkRes = await runCli(BUILDA_BIN, ['bundle-check', zipName]);
  if (checkRes.stdout.trim()) logs.push(checkRes.stdout.trim());
  if (checkRes.stderr.trim()) logs.push(checkRes.stderr.trim());

  const bundleBytes = getFileSize(zipPath);
  if (checkRes.ok) {
    logs.push('[3/3] Builda bundle-check PASSED!');
  }

  return {
    ok: checkRes.ok,
    zipName,
    zipPath,
    manifestPath,
    bundleBytes,
    logs,
  };
}

async function packageAppBundle(): Promise<{
  ok: boolean;
  zipName: string;
  zipPath: string;
  manifestPath: string;
  bundleBytes: number | null;
  logs: string[];
}> {
  const logs: string[] = [];
  const zipName = 'builda-web.zip';
  const zipPath = path.join(ROOT_DIR, zipName);
  const manifestPath = path.join(ROOT_DIR, 'builda.publish.json');

  logs.push('$ npm run package:builda');
  const pkgRes = await runCli('node', ['scripts/package-builda.js'], 180000);
  if (pkgRes.stdout.trim()) logs.push(pkgRes.stdout.trim());
  if (pkgRes.stderr.trim()) logs.push(pkgRes.stderr.trim());

  return {
    ok: pkgRes.ok,
    zipName,
    zipPath,
    manifestPath,
    bundleBytes: getFileSize(zipPath),
    logs,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/builda/status', async (_req: Request, res: Response) => {
    const cliInstalled = ensureBuildaExecutable();
    if (!cliInstalled) {
      res.json({
        available: true,
        cliInstalled: false,
        error: 'Builda CLI not found at .builda-agent/builda',
      });
      return;
    }

    const checkRes = await runCli(BUILDA_BIN, ['check']);
    const kv = parseKeyValues(checkRes.stdout);
    const authStatusRes = await runCli(BUILDA_BIN, ['auth', 'status']);

    const authAuthorized =
      kv['grant'] !== 'missing' &&
      kv['agent-authorization'] !== 'missing' &&
      !authStatusRes.stdout.includes('grant=missing');

    res.json({
      available: true,
      cliInstalled: true,
      version: kv['builda-version'] ?? '0.4.188',
      sdkVersion: kv['sdk-version'] ?? '0.38.1',
      engine: kv['engine'] ?? 'h5',
      authAuthorized,
      gameId: kv['project-game-id'] && kv['project-game-id'] !== 'none' ? kv['project-game-id'] : null,
      appZipBytes: getFileSize(path.join(ROOT_DIR, 'builda-web.zip')),
      gameZipBytes: getFileSize(path.join(ROOT_DIR, 'builda-game.zip')),
      rawCheck: checkRes.stdout.trim(),
    });
  });

  app.post('/api/builda/auth', async (_req: Request, res: Response) => {
    if (!ensureBuildaExecutable()) {
      res.status(400).json({ ok: false, error: 'Builda CLI is not installed.' });
      return;
    }

    const authRes = await runCli(BUILDA_BIN, ['auth', '--print-link', '--json']);
    let parsed: Record<string, unknown> | null = null;
    try {
      const jsonLine = authRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.startsWith('{') && l.endsWith('}'));
      if (jsonLine) {
        parsed = JSON.parse(jsonLine) as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }

    const checkRes = await runCli(BUILDA_BIN, ['check']);
    const kv = parseKeyValues(checkRes.stdout);
    const isAuthorized =
      parsed?.status === 'authorized' ||
      (kv['grant'] !== 'missing' && kv['agent-authorization'] !== 'missing');

    res.json({
      ok: authRes.ok || Boolean(parsed),
      authorized: isAuthorized,
      auth: parsed,
      logs: [authRes.stdout.trim(), authRes.stderr.trim()].filter(Boolean),
    });
  });

  app.post('/api/builda/package', async (req: Request, res: Response) => {
    if (!ensureBuildaExecutable()) {
      res.status(400).json({ ok: false, error: 'Builda CLI is not installed.' });
      return;
    }

    const body = (req.body ?? {}) as {
      target?: 'project' | 'app';
      html?: string;
      projectJson?: string;
      manifest?: Record<string, unknown>;
    };
    const target = body.target === 'app' ? 'app' : 'project';

    if (target === 'project') {
      if (typeof body.html !== 'string' || !body.html.trim()) {
        res.status(400).json({ ok: false, error: 'Missing standalone HTML payload for project.' });
        return;
      }
      const pkg = await packageProjectBundle(body.html, body.projectJson, body.manifest);
      res.status(pkg.ok ? 200 : 500).json(pkg);
      return;
    }

    const pkg = await packageAppBundle();
    res.status(pkg.ok ? 200 : 500).json(pkg);
  });

  app.post('/api/builda/publish', async (req: Request, res: Response) => {
    if (!ensureBuildaExecutable()) {
      res.status(400).json({ ok: false, error: 'Builda CLI is not installed.' });
      return;
    }

    const body = (req.body ?? {}) as {
      target?: 'project' | 'app';
      html?: string;
      projectJson?: string;
      manifest?: Record<string, unknown>;
    };
    const target = body.target === 'app' ? 'app' : 'project';
    const logs: string[] = [];

    // 1. Package & validate bundle
    let pkg: Awaited<ReturnType<typeof packageAppBundle>>;
    if (target === 'project') {
      if (typeof body.html !== 'string' || !body.html.trim()) {
        res.status(400).json({ ok: false, error: 'Missing standalone HTML payload for project.' });
        return;
      }
      pkg = await packageProjectBundle(body.html, body.projectJson, body.manifest);
    } else {
      pkg = await packageAppBundle();
    }
    logs.push(...pkg.logs);

    if (!pkg.ok) {
      res.status(500).json({
        ok: false,
        needsAuth: false,
        error: 'Packaging or bundle-check failed before publish.',
        logs,
      });
      return;
    }

    // 2. Check Builda account authorization before running publish
    const checkRes = await runCli(BUILDA_BIN, ['check']);
    const kv = parseKeyValues(checkRes.stdout);
    const isAuthorized = kv['grant'] !== 'missing' && kv['agent-authorization'] !== 'missing';

    if (!isAuthorized) {
      logs.push('Builda authorization required. Generating sign-in link...');
      const authRes = await runCli(BUILDA_BIN, ['auth', '--print-link', '--json']);
      let parsedAuth: Record<string, unknown> | null = null;
      try {
        const jsonLine = authRes.stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.startsWith('{') && l.endsWith('}'));
        if (jsonLine) {
          parsedAuth = JSON.parse(jsonLine) as Record<string, unknown>;
        }
      } catch {
        parsedAuth = null;
      }
      if (authRes.stdout.trim()) logs.push(authRes.stdout.trim());

      res.json({
        ok: false,
        needsAuth: true,
        zipName: pkg.zipName,
        bundleBytes: pkg.bundleBytes,
        auth: parsedAuth,
        logs,
      });
      return;
    }

    // 3. Execute real builda publish command
    logs.push(`$ ./.builda-agent/builda publish ${pkg.zipName} ${path.relative(ROOT_DIR, pkg.manifestPath)}`);
    const pubRes = await runCli(
      BUILDA_BIN,
      ['publish', pkg.zipName, pkg.manifestPath],
      180000
    );
    if (pubRes.stdout.trim()) logs.push(pubRes.stdout.trim());
    if (pubRes.stderr.trim()) logs.push(pubRes.stderr.trim());

    const pubKv = parseKeyValues(pubRes.stdout);
    res.status(pubRes.ok ? 200 : 500).json({
      ok: pubRes.ok,
      needsAuth: false,
      zipName: pkg.zipName,
      bundleBytes: pkg.bundleBytes,
      draftInfo: {
        gameId: pubKv['gameId'] ?? pubKv['project-game-id'] ?? null,
        version: pubKv['version'] ?? null,
        bundleVersion: pubKv['bundleVersion'] ?? null,
        orientation: pubKv['orientation'] ?? null,
      },
      logs,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Forja server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Forja server:', err);
  process.exit(1);
});
