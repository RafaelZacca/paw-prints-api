// Fixed configuration for the e2e suite. These are fake, test-only values (no real credentials): the specs stub the
// database and never call Google. They overwrite anything set in the shell or in a .env file, so the suite always
// runs against the same configuration.
Object.assign(process.env, {
  DATABASE_URL: 'postgresql://e2e:e2e@127.0.0.1:1/e2e-not-used',
  JWT_SECRET: 'e2e-test-only-jwt-secret',
  GOOGLE_CLIENT_ID: 'e2e-test-google-client-id',
  GOOGLE_CLIENT_SECRET: 'e2e-test-google-client-secret',
  API_URL: 'http://api.e2e.test',
  PLATFORM: 'web',
  WEB_REDIRECT_URL: 'http://web.e2e.test',
  MOBILE_REDIRECT_URL: 'pawprints-e2e',
});
