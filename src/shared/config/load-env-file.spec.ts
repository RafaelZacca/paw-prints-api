import { spawnSync } from 'child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadEnvFile } from './load-env-file';
import { ConfigValidationError } from './app-config';

/**
 * process.loadEnvFile writes to the real process environment, which Jest does not expose to the test sandbox,
 * so the loading cases run loadEnvFile in a child Node process and read the result back.
 */
function loadInChildProcess(envFile: string, env: Record<string, string>): Record<string, string | null> {
  const script = `
    const { loadEnvFile } = require(${JSON.stringify(join(__dirname, 'load-env-file'))});
    loadEnvFile(process.argv[1]);
    const keys = ['SPEC_A', 'SPEC_B', 'SPEC_C'];
    console.log(JSON.stringify(Object.fromEntries(keys.map((key) => [key, process.env[key] ?? null]))));
  `;
  const result = spawnSync(process.execPath, ['-r', require.resolve('ts-node/register/transpile-only'), '-e', script, envFile], {
    // ts-node and the tsconfig are resolved from this repo, so the spec does not depend on the working directory.
    env: { ...env, TS_NODE_PROJECT: join(__dirname, '..', '..', '..', 'tsconfig.json') },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(result.stderr);
  }
  return JSON.parse(result.stdout) as Record<string, string | null>;
}

describe('loadEnvFile', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'load-env-file-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function writeEnv(content: string): string {
    const path = join(dir, '.env');
    writeFileSync(path, content);
    return path;
  }

  it('should fill variables that are not set', () => {
    const loaded = loadInChildProcess(writeEnv('SPEC_A="from-file"\nSPEC_B=other\n'), {});

    expect(loaded).toEqual({ SPEC_A: 'from-file', SPEC_B: 'other', SPEC_C: null });
  });

  it('should keep variables already set in the environment, including empty ones', () => {
    const loaded = loadInChildProcess(writeEnv('SPEC_A=from-file\nSPEC_B=from-file\nSPEC_C=from-file\n'), { SPEC_A: 'from-shell', SPEC_B: '' });

    expect(loaded).toEqual({ SPEC_A: 'from-shell', SPEC_B: '', SPEC_C: 'from-file' });
  });

  it('should do nothing when the file does not exist', () => {
    expect(() => loadEnvFile(join(dir, 'missing.env'))).not.toThrow();
    expect(loadInChildProcess(join(dir, 'missing.env'), { SPEC_A: 'from-shell' })).toEqual({ SPEC_A: 'from-shell', SPEC_B: null, SPEC_C: null });
  });

  // Permissions do not restrict root, so the case only runs as a regular user.
  const itAsRegularUser = process.getuid?.() === 0 ? it.skip : it;

  itAsRegularUser('should fail, naming the file but no value, when the file exists but cannot be read', () => {
    const path = writeEnv('SPEC_A=unreadable-value\n');
    chmodSync(path, 0o000);

    expect(() => loadEnvFile(path)).toThrow(new ConfigValidationError([`${path} exists but could not be read`]));
  });

  it('should rethrow any other error', () => {
    // A directory is not a readable env file.
    expect(() => loadEnvFile(dir)).toThrow();
  });
});
