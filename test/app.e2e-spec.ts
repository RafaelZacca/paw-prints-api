import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/shared/prisma/prisma.service';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    // The full app is wired with the e2e config from setup-e2e-env.ts. No route used here touches the database.
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    // Listen once on a fixed loopback address so supertest reuses this server. Without it, supertest opens a new
    // random port per request, which occasionally collided with another local listener (flaky "Parse Error").
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer()).get('/').expect(200).expect('Hello World!');
  });

  it('/auth/google (GET) redirects to Google with the configured client and callback', async () => {
    const response = await request(app.getHttpServer()).get('/auth/google').expect(302);
    const location = response.headers.location;

    expect(location).toMatch(/^https:\/\/accounts\.google\.com\//);
    expect(location).toContain('client_id=e2e-test-google-client-id');
    expect(location).toContain('redirect_uri=http%3A%2F%2Fapi.e2e.test%2Fauth%2Fgoogle%2Fcallback');
  });

  it('signs JWTs with the configured JWT_SECRET, the one JwtStrategy verifies with', () => {
    const token = app.get(JwtService).sign({ userId: 1, email: 'a@e2e.test' });

    expect(new JwtService({ secret: process.env.JWT_SECRET }).verify(token)).toMatchObject({ userId: 1, email: 'a@e2e.test' });
    expect(() => new JwtService({ secret: 'some-other-secret' }).verify(token)).toThrow();
  });

  it('builds one PrismaService for the whole app, so every module shares one database client and pool', () => {
    expect(app.get(PrismaService, { strict: false, each: true })).toHaveLength(1);
  });
});
