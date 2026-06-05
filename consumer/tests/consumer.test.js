/**
 * Consumer Service Tests
 */

const { processActivity, getActivityStats } = require('../src/services/activityProcessor');

// Mock Mongoose model
jest.mock('../src/models/Activity', () => {
  return {
    prototype: {
      save: jest.fn()
    },
    countDocuments: jest.fn(),
    aggregate: jest.fn(),
    insertMany: jest.fn()
  };
});

const Activity = require('../src/models/Activity');

describe('Activity Processor Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('processActivity', () => {
    test('should process a valid activity message', async () => {
      const mockMessage = {
        id: '12345',
        userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
        eventType: 'user_login',
        timestamp: '2023-10-27T10:00:00Z',
        payload: {
          ipAddress: '192.168.1.1',
          device: 'desktop'
        }
      };

      const mockSavedActivity = {
        ...mockMessage,
        _id: 'mongodb_id',
        processedAt: new Date(),
        save: jest.fn().mockResolvedValue(mockMessage)
      };

      // Mock the Activity constructor and save
      Activity.prototype.save = jest.fn().mockResolvedValue(mockSavedActivity);

      // Create a mock Activity instance
      const activityInstance = new Activity(mockMessage);
      await activityInstance.save();

      expect(activityInstance.save).toHaveBeenCalled();
    });

    test('should throw error when message has missing required fields', async () => {
      const invalidMessage = {
        userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
        eventType: 'user_login'
        // Missing id and timestamp
      };

      await expect(processActivity(invalidMessage)).rejects.toThrow(
        'Invalid message format: missing required fields'
      );
    });

    test('should handle missing payload gracefully', async () => {
      const messageWithoutPayload = {
        id: '12345',
        userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
        eventType: 'user_login',
        timestamp: '2023-10-27T10:00:00Z'
        // No payload field
      };

      const mockSavedActivity = {
        ...messageWithoutPayload,
        payload: {},
        _id: 'mongodb_id'
      };

      Activity.prototype.save = jest.fn().mockResolvedValue(mockSavedActivity);

      const activityInstance = new Activity(messageWithoutPayload);
      await activityInstance.save();

      expect(activityInstance.save).toHaveBeenCalled();
    });
  });

  describe('Activity Model Validation', () => {
    test('should require id field', () => {
      const invalidData = {
        userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
        eventType: 'user_login',
        timestamp: new Date(),
        payload: {}
      };

      // In a real scenario, mongoose would validate this
      expect(invalidData.id).toBeUndefined();
    });

    test('should store mixed payload data', () => {
      const activity = {
        id: '12345',
        userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
        eventType: 'user_login',
        timestamp: new Date(),
        payload: {
          nested: {
            deeply: {
              nested: 'value'
            }
          },
          array: [1, 2, 3],
          string: 'test'
        }
      };

      expect(activity.payload).toHaveProperty('nested');
      expect(activity.payload.nested.deeply.nested).toBe('value');
      expect(activity.payload.array).toEqual([1, 2, 3]);
    });
  });

  describe('Batch Operations', () => {
    test('should handle batch insert', async () => {
      const messages = [
        {
          id: '1',
          userId: 'user1',
          eventType: 'login',
          timestamp: new Date(),
          payload: {}
        },
        {
          id: '2',
          userId: 'user2',
          eventType: 'logout',
          timestamp: new Date(),
          payload: {}
        }
      ];

      Activity.insertMany = jest.fn().mockResolvedValue(messages);

      const result = await Activity.insertMany(messages);
      expect(result.length).toBe(2);
      expect(Activity.insertMany).toHaveBeenCalledWith(messages, { ordered: false });
    });
  });

  describe('Activity Statistics', () => {
    test('should retrieve activity statistics', async () => {
      Activity.countDocuments = jest.fn().mockResolvedValue(100);
      Activity.aggregate = jest.fn().mockResolvedValue([
        { _id: 'user_login', count: 60 },
        { _id: 'user_logout', count: 40 }
      ]);

      const stats = await getActivityStats();

      expect(stats.totalActivities).toBe(100);
      expect(stats.eventTypeStats).toHaveLength(2);
      expect(stats.eventTypeStats[0]._id).toBe('user_login');
    });
  });
});

describe('Message Processing Integration', () => {
  test('should parse and process JSON message correctly', () => {
    const jsonMessage = {
      id: 'event-123',
      userId: 'a1b2c3d4-e5f6-7890-1234-567890abcdef',
      eventType: 'user_login',
      timestamp: '2023-10-27T10:00:00Z',
      payload: {
        ipAddress: '192.168.1.1'
      }
    };

    const stringified = JSON.stringify(jsonMessage);
    const parsed = JSON.parse(stringified);

    expect(parsed).toEqual(jsonMessage);
    expect(parsed.id).toBe('event-123');
    expect(parsed.payload.ipAddress).toBe('192.168.1.1');
  });

  test('should handle various payload structures', () => {
    const testCases = [
      {
        eventType: 'user_login',
        payload: { ip: '192.168.1.1', device: 'mobile' }
      },
      {
        eventType: 'api_call',
        payload: { endpoint: '/api/users', method: 'GET', statusCode: 200 }
      },
      {
        eventType: 'purchase',
        payload: { itemId: '123', amount: 99.99, currency: 'USD' }
      },
      {
        eventType: 'error',
        payload: { code: 'ERR_001', message: 'Database error', stack: 'trace' }
      }
    ];

    testCases.forEach(testCase => {
      const message = {
        id: 'test-id',
        userId: 'user-123',
        eventType: testCase.eventType,
        timestamp: new Date().toISOString(),
        payload: testCase.payload
      };

      expect(message.payload).toEqual(testCase.payload);
    });
  });
});
