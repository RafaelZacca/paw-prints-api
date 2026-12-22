import { existsSync } from 'fs';
import { ConfigValidationError } from './app-config';

/**
 * Loads a .env file into process.env when it exists.
 * Variables already set in the environment (even to an empty value) are kept, so the shell always wins.
 * A missing file is not an error: the variables may come from the environment alone.
 * A file that exists but cannot be read is an error, so it is never mistaken for a missing one.
 */
export function loadEnvFile(path = '.env'): void {
  try {
    process.loadEnvFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
    // Node reports an unreadable file (for example, no read permission) as ENOENT too.
    if (existsSync(path)) {
      throw new ConfigValidationError([`${path} exists but could not be read`]);
    }
  }
}
