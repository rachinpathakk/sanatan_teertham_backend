import request from 'supertest';
import type { App } from 'supertest/types';

import { createTestApp, type TestApp } from '../utils/test-app';

/**
 * Cross-cutting HTTP behaviour: envelopes, errors, request ids, security
 * headers, CORS, health and Swagger, through the full middleware stack.
 */
describe('Application (e2e)', () => {
  let testApp: TestApp;
  let server: App;

  beforeAll(async () => {
    testApp = await createTestApp();
    server = testApp.app.getHttpServer() as App;
  });

  afterAll(() => testApp.close());

  describe('health', () => {
    it('GET /api/v1/health reports uptime and database status', async () => {
      const res = await request(server).get('/api/v1/health').expect(200);

      expect(res.body).toMatchObject({
        success: true,
        statusCode: 200,
        data: {
          status: 'ok',
          uptimeSeconds: expect.any(Number),
          checks: { database: 'up' },
        },
        path: '/api/v1/health',
      });
    });

    it('GET /api/v1/health/live needs no dependencies', async () => {
      const res = await request(server).get('/api/v1/health/live').expect(200);
      expect(res.body.data.checks).toBeUndefined();
    });

    it('GET /api/v1/health/ready checks the database', async () => {
      const res = await request(server).get('/api/v1/health/ready').expect(200);
      expect(res.body.data.checks).toEqual({ database: 'up' });
    });
  });

  describe('request ids', () => {
    it('generates one per request and returns it in header and body', async () => {
      const res = await request(server).get('/api/v1/health/live').expect(200);

      expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
    });

    it('propagates a well-formed incoming X-Request-Id, including on errors', async () => {
      const res = await request(server)
        .get('/api/v1/does-not-exist')
        .set('X-Request-Id', 'upstream-trace-0001')
        .expect(404);

      expect(res.headers['x-request-id']).toBe('upstream-trace-0001');
      expect(res.body.requestId).toBe('upstream-trace-0001');
    });

    it('replaces a malformed incoming id', async () => {
      const res = await request(server)
        .get('/api/v1/health/live')
        .set('X-Request-Id', 'bad id with spaces')
        .expect(200);
      expect(res.headers['x-request-id']).not.toBe('bad id with spaces');
    });
  });

  describe('errors', () => {
    it('unknown routes return the standard 404 envelope', async () => {
      const res = await request(server)
        .get('/api/v1/does-not-exist')
        .expect(404);

      expect(res.body).toEqual({
        success: false,
        statusCode: 404,
        message: expect.any(String),
        errorCode: 'NOT_FOUND',
        errors: [],
        path: '/api/v1/does-not-exist',
        timestamp: expect.any(String),
        requestId: expect.any(String),
      });
    });

    it('malformed JSON returns 400 in the standard format', async () => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email":')
        .expect(400);

      expect(res.body).toMatchObject({
        success: false,
        errorCode: 'BAD_REQUEST',
      });
    });

    it('bodies over BODY_LIMIT are rejected with 413', async () => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/json')
        .send({ padding: 'x'.repeat(1_100_000) })
        .expect(413);

      expect(res.body.errorCode).toBe('PAYLOAD_TOO_LARGE');
    });

    it('validation errors list every failing field', async () => {
      const res = await request(server)
        .post('/api/v1/auth/register')
        .send({ email: 'nope', password: '123', isAdmin: true })
        .expect(400);

      expect(res.body.errorCode).toBe('VALIDATION_ERROR');
      expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(
        expect.arrayContaining(['email', 'password', 'firstName', 'isAdmin']),
      );
    });

    it('never includes stack traces outside development', async () => {
      const res = await request(server).get('/api/v1/does-not-exist');
      expect(res.body.debug).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toMatch(/at .*\.(js|ts):\d+/);
    });
  });

  describe('security', () => {
    it('sends Helmet security headers and hides the framework', async () => {
      const res = await request(server).get('/api/v1/health/live');

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBeDefined();
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('allows CORS only for configured origins', async () => {
      const allowed = await request(server)
        .get('/api/v1/health/live')
        .set('Origin', 'http://localhost:5173');
      const denied = await request(server)
        .get('/api/v1/health/live')
        .set('Origin', 'https://evil.example');

      expect(allowed.headers['access-control-allow-origin']).toBe(
        'http://localhost:5173',
      );
      expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('protects routes by default', async () => {
      const res = await request(server).get('/api/v1/users/me').expect(401);
      expect(res.body.errorCode).toBe('TOKEN_MISSING');
    });
  });

  it('serves the OpenAPI document with bearer auth and the documented routes', async () => {
    const res = await request(server).get('/api/docs/json').expect(200);

    expect(res.body.info.title).toBeDefined();
    expect(res.body.components.securitySchemes['access-token']).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/auth/login',
        '/api/v1/users',
        '/api/v1/users/{id}',
        '/api/v1/health',
      ]),
    );
  });
});
