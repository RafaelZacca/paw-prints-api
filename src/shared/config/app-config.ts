/** Injection token for the validated {@link AppConfig}. */
export const APP_CONFIG = Symbol('APP_CONFIG');

export const PLATFORMS = ['web', 'mobile'] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface AppConfig {
  port: string;
  jwtSecret: string;
  google: {
    clientId: string;
    clientSecret: string;
    callbackUrl: string;
  };
  /** Default platform, used when a sign-in request does not name one (PLATFORM, default web). */
  platform: Platform;
  /**
   * Login redirect base per platform (WEB_REDIRECT_URL, MOBILE_REDIRECT_URL).
   * Only platforms whose variable is set are present; the default platform always is.
   */
  loginRedirectUrls: Partial<Record<Platform, string>>;
}

const DEFAULT_PORT = '3000';
const DEFAULT_PLATFORM: Platform = 'web';
const REDIRECT_VARIABLE: Record<Platform, string> = {
  web: 'WEB_REDIRECT_URL',
  mobile: 'MOBILE_REDIRECT_URL',
};

/** Thrown when the environment does not hold a usable configuration. The message names variables, never values. */
export class ConfigValidationError extends Error {
  constructor(problems: string[]) {
    super(`Invalid configuration: ${problems.join('; ')}`);
    this.name = 'ConfigValidationError';
  }
}

/** Unset, empty and whitespace-only values all count as missing. */
function isSet(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== '';
}

function missingProblem(names: string[]): string {
  return `missing required environment variables: ${names.join(', ')}`;
}

/** Exact, case-sensitive match against PLATFORMS. Values are not trimmed. */
export function isPlatform(value: unknown): value is Platform {
  return typeof value === 'string' && (PLATFORMS as readonly string[]).includes(value);
}

/**
 * Reads JWT_SECRET with the same rule `loadAppConfig` applies to it.
 * Kept separate so the JWT strategy can be built on its own, without the config provider.
 */
export function readJwtSecret(env: NodeJS.ProcessEnv): string {
  const secret = env.JWT_SECRET;
  if (!isSet(secret)) {
    throw new ConfigValidationError([missingProblem(['JWT_SECRET'])]);
  }
  return secret;
}

/**
 * Validates every setting the API needs and returns them typed.
 * All problems are collected and reported together in one ConfigValidationError.
 * Values are returned as given (not trimmed).
 */
export function loadAppConfig(env: NodeJS.ProcessEnv): AppConfig {
  const required = ['DATABASE_URL', 'JWT_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'API_URL'];
  const problems: string[] = [];

  const platformValue = env.PLATFORM?.trim() ?? '';
  const platform = platformValue === '' ? DEFAULT_PLATFORM : platformValue;
  const validPlatform = isPlatform(platform);
  if (validPlatform) {
    // The redirect variable is only known once the platform is valid.
    required.push(REDIRECT_VARIABLE[platform]);
  }

  const missing = required.filter((name) => !isSet(env[name]));
  if (missing.length > 0) {
    problems.push(missingProblem(missing));
  }
  if (!validPlatform) {
    problems.push(`PLATFORM must be one of: ${PLATFORMS.join(', ')}`);
  }
  // `!validPlatform` is already covered by `problems`; it is repeated so TypeScript narrows `platform` to Platform below.
  if (problems.length > 0 || !validPlatform) {
    throw new ConfigValidationError(problems);
  }

  // The default platform's URL is required above; any other platform is enabled only when its variable is set.
  const loginRedirectUrls: Partial<Record<Platform, string>> = {};
  for (const candidate of PLATFORMS) {
    const url = env[REDIRECT_VARIABLE[candidate]];
    if (isSet(url)) {
      loginRedirectUrls[candidate] = url;
    }
  }

  const port = env.PORT?.trim();
  return {
    port: port ? port : DEFAULT_PORT,
    jwtSecret: env.JWT_SECRET as string,
    google: {
      clientId: env.GOOGLE_CLIENT_ID as string,
      clientSecret: env.GOOGLE_CLIENT_SECRET as string,
      callbackUrl: `${env.API_URL}/auth/google/callback`,
    },
    platform,
    loginRedirectUrls,
  };
}
