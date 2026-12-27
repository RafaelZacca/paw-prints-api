import { spawnSync } from 'child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/**
 * Runs the real bootstrap in a child Node process, from a temporary directory (empty unless a case adds a .env),
 * and checks that it stops before the app is created.
 */
function runBootstrap(cwd: string) {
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
  return { ...result, lines: `${result.stdout}${result.stderr}`.trim().split('\n') };
}

// Permissions do not restrict root, so the unreadable-file case only runs as a regular user.
const itAsRegularUser = process.getuid?.() === 0 ? it.skip : it;

describe('bootstrap (main.ts) with an invalid configuration', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'main-spec-'));
  });

  afterEach(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  it('should print one [Config] line naming the missing variables and exit with code 1 without starting', () => {
    const { signal, status, lines } = runBootstrap(cwd);

    expect(signal).toBeNull();
    expect(status).toBe(1);
    // Exactly one line: no stack trace and no output from the Nest app, which was never created.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[Config]');
    expect(lines[0]).toContain('Invalid configuration: missing required environment variables: GOOGLE_CLIENT_SECRET, API_URL, WEB_REDIRECT_URL');
    expect(lines[0]).not.toContain('value');
  }, 40000);

  it('should read the .env of its working directory, tolerate a malformed line and report problems without printing values', () => {
    writeFileSync(
      join(cwd, '.env'),
      ['GOOGLE_CLIENT_SECRET=hostile-value', 'API_URL=http://evil.test', 'PLATFORM=nonsense-value', 'this is not a valid line', ''].join('\n'),
    );

    const { signal, status, lines } = runBootstrap(cwd);

    expect(signal).toBeNull();
    expect(status).toBe(1);
    // The variables the process lacked came from this .env, so the only problem left is the invalid platform.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[Config]');
    expect(lines[0]).toContain('Invalid configuration: PLATFORM must be one of: web, mobile');
    expect(lines[0]).not.toContain('value');
    expect(lines[0]).not.toContain('evil.test');
  }, 40000);

  itAsRegularUser(
    'should print one [Config] line and exit with code 1 when .env exists but cannot be read',
    () => {
      const envFile = join(cwd, '.env');
      writeFileSync(envFile, 'GOOGLE_CLIENT_SECRET=unreadable-value\n');
      chmodSync(envFile, 0o000);

      const { signal, status, lines } = runBootstrap(cwd);

      expect(signal).toBeNull();
      expect(status).toBe(1);
      // Exactly one line: the error is reported as a configuration problem, not as an uncaught stack trace.
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('[Config]');
      expect(lines[0]).toContain('Invalid configuration: .env exists but could not be read');
      expect(lines[0]).not.toContain('value');
    },
    40000,
  );
});
