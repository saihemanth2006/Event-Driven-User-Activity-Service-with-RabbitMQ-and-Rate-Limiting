/**
 * API Tests using Jest and Supertest
 */

const request = require('supertest');
const express = require('express');
const { activitySchema } = require('../src/controllers/activityController');
const rateLimiter = require('../src/middlewares/rateLimiter');

// Mock Express app for testing
const createTestApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/activities', rateLimiter.middleware());
  
  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'healthy' });
  });

  return app;
};

describe('Rate Limiter Middleware', () => {
  let app;

  beforeEach(() => {
    app = createTestApp();
  });

  test('should allow requests under the limit', async () => {
    app.post('/api/v1/activities', (req, res) => {
      res.status(202).json({ message: 'accepted' });
    });

    for (let i = 0; i < 5; i++) {
      const response = await request(app)
        .post('/api/v1/activities')
        .send({});

      expect(response.status).not.toBe(429);
    }
  });

  test('should reject requests exceeding the limit', async () => {
    app.post('/api/v1/activities', (req, res) => {
      res.status(202).json({ message: 'accepted' });
    });

    // Make 50 requests (the limit)
    for (let i = 0; i < 50; i++) {
      await request(app)
        .post('/api/v1/activities')
        .send({});
    }

    // The 51st request should be rejected
    const response = await request(app)
      .post('/api/v1/activities')
      .send({});

    expect(response.status).toBe(429);
    expect(response.body.error).toBe('Too Many Requests');
  });

  test('should include rate limit headers in response', async () => {
    app.post('/api/v1/activities', (req, res) => {
      res.status(202).json({ message: 'accepted' });
    });

    const response = await request(app)
      .post('/api/v1/activities')
      .send({});

    expect(response.headers['x-ratelimit-limit']).toBe('50');
    expect(response.headers['x-ratelimit-remaining']).toBeDefined();
    expect(response.headers['x-ratelimit-reset']).toBeDefined();
  });

  test('should include Retry-After header when rate limited', async () => {
    app.post('/api/v1/activities', (req, res) => {
      res.status(202).json({ message: 'accepted' });
    });

    // Make requests to hit the limit
    for (let i = 0; i < 50; i++) {
      await request(app)
        .post('/api/v1/activities')
        .send({});
    }

    const response = await request(app)
      .post('/api/v1/activities')
      .send({});

    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toBeDefined();
  });
});

describe('Activity Controller - Validation Schema', () => {
  test('should validate valid activity payload', () => {
    const validPayload = {
      userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
      eventType: 'user_login',
      timestamp: '2023-10-27T10:00:00Z',
      payload: {
        ipAddress: '192.168.1.1',
        device: 'desktop',
        browser: 'Chrome'
      }
    };

    const { error } = activitySchema.validate(validPayload);
    expect(error).toBeUndefined();
  });

  test('should reject invalid userId (not a UUID)', () => {
    const invalidPayload = {
      userId: 'not-a-uuid',
      eventType: 'user_login',
      timestamp: '2023-10-27T10:00:00Z',
      payload: {}
    };

    const { error } = activitySchema.validate(invalidPayload);
    expect(error).toBeDefined();
  });

  test('should reject missing eventType', () => {
    const invalidPayload = {
      userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
      timestamp: '2023-10-27T10:00:00Z',
      payload: {}
    };

    const { error } = activitySchema.validate(invalidPayload);
    expect(error).toBeDefined();
  });

  test('should reject invalid timestamp (not ISO-8601)', () => {
    const invalidPayload = {
      userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
      eventType: 'user_login',
      timestamp: 'not-a-date',
      payload: {}
    };

    const { error } = activitySchema.validate(invalidPayload);
    expect(error).toBeDefined();
  });

  test('should reject missing payload', () => {
    const invalidPayload = {
      userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
      eventType: 'user_login',
      timestamp: '2023-10-27T10:00:00Z'
    };

    const { error } = activitySchema.validate(invalidPayload);
    expect(error).toBeDefined();
  });

  test('should reject empty eventType', () => {
    const invalidPayload = {
      userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
      eventType: '',
      timestamp: '2023-10-27T10:00:00Z',
      payload: {}
    };

    const { error } = activitySchema.validate(invalidPayload);
    expect(error).toBeDefined();
  });
});

describe('Health Endpoint', () => {
  test('should return healthy status', async () => {
    const app = express();
    app.get('/health', (req, res) => {
      res.status(200).json({ status: 'healthy', timestamp: new Date() });
    });

    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('healthy');
  });
});
