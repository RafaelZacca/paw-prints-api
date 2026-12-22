import { spawnSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/**
 * Runs the real bootstrap in a child Node process, from an empty directory (so no .env is loaded),
 * with an incomplete configuration, and checks that it stops before the app is created.
 */
describe('bootstrap (main.ts) with an invalid configuration', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'main-spec-'));
  });

  afterEach(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  it('should print one [Config] line naming the missing variables and exit with code 1 without starting', () => {
    const result = spawnSync(process.execPath, ['-r', require.resolve('ts-node/register/transpile-only'), join(__dirname, 'main.ts')], {
      cwd,
      env: {
        TS_NODE_PROJECT: join(__dirname, '..', 'tsconfig.json'),
        NO_COLOR: '1',
        PORT: '0',
        DATABASE_URL: 'postgresql://main-spec-db-value@127.0.0.1:1/unused',
        JWT_SECRET: 'main-spec-secret-value',
        GOOGLE_CLIENT_ID: 'main-spec-client-id-value',
      },
      encoding: 'utf8',
      // A process that went on to listen would never exit by itself.
      timeout: 30000,
    });
    const lines = `${result.stdout}${result.stderr}`.trim().split('\n');

    expect(result.signal).toBeNull();
    expect(result.status).toBe(1);
    // Exactly one line: no stack trace and no output from the Nest app, which was never created.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[Config]');
    expect(lines[0]).toContain('Invalid configuration: missing required environment variables: GOOGLE_CLIENT_SECRET, API_URL, WEB_REDIRECT_URL');
    expect(lines[0]).not.toContain('value');
  }, 40000);
});
