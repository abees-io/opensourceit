import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnv } from '../src/index.js';
import { runCli } from '../src/cli.js';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'envguard-test-'));
}

describe('loadEnv programmatic API', () => {
  it('loads .env, validates against .envguard.json, and optionally throws', () => {
    const dir = createTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'PORT=3000\nAPP_URL=https://example.com\n');
      fs.writeFileSync(
        path.join(dir, '.envguard.json'),
        JSON.stringify({
          PORT: { type: 'port', required: true },
          APP_URL: { type: 'url', required: true },
        })
      );

      const res = loadEnv({ cwd: dir });
      assert.equal(res.valid, true);
      assert.equal(res.env['PORT'], 3000);

      fs.writeFileSync(path.join(dir, '.env'), 'PORT=invalid\n');
      assert.throws(() => loadEnv({ cwd: dir, throwOnError: true }), /Environment validation failed/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('CLI commands (init, check, types)', () => {
  it('runs init, check, and types end-to-end', async () => {
    const dir = createTempDir();
    try {
      fs.writeFileSync(
        path.join(dir, '.env.example'),
        '# App port\nPORT=8080\n# @type enum(dev,prod)\nNODE_ENV=dev\n'
      );
      fs.writeFileSync(path.join(dir, '.env'), 'PORT=3000\nNODE_ENV=prod\n');

      // 1. init
      const initCode = await runCli(['init'], dir);
      assert.equal(initCode, 0);
      assert.equal(fs.existsSync(path.join(dir, '.envguard.json')), true);

      // 2. check (valid)
      const checkOk = await runCli(['check', '--quiet'], dir);
      assert.equal(checkOk, 0);

      // 3. types
      const typesCode = await runCli(['types', '--out', 'env.d.ts'], dir);
      assert.equal(typesCode, 0);
      const dts = fs.readFileSync(path.join(dir, 'env.d.ts'), 'utf8');
      assert.match(dts, /readonly NODE_ENV: 'dev' \| 'prod';/);

      // 4. check (invalid) -> exit code 1
      fs.writeFileSync(path.join(dir, '.env'), 'PORT=not_a_port\nNODE_ENV=invalid\n');
      const checkFail = await runCli(['check', '--quiet'], dir);
      assert.equal(checkFail, 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
