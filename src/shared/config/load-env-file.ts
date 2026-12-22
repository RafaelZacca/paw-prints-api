/**
 * Loads a .env file into process.env when it exists.
 * Variables already set in the environment (even to an empty value) are kept, so the shell always wins.
 * A missing file is not an error: the variables may come from the environment alone.
 */
export function loadEnvFile(path = '.env'): void {
  try {
    process.loadEnvFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
}
