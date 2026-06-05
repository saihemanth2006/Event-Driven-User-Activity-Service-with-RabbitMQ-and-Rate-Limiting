/**
 * Activity Controller
 * Handles user activity ingestion and validation
 */

const { v4: uuidv4 } = require('uuid');
const Joi = require('joi');
const { publishMessage } = require('../utils/rabbitmq');

/**
 * Validation schema for activity events
 */
const activitySchema = Joi.object({
  userId: Joi.string().uuid().required(),
  eventType: Joi.string().min(1).max(255).required(),
  timestamp: Joi.date().iso().required(),
  payload: Joi.object().required()
});

/**
 * POST /api/v1/activities - Ingest a user activity event
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
async function createActivity(req, res) {
  try {
    // Validate request body
    const { error, value } = activitySchema.validate(req.body);

    if (error) {
      return res.status(400).json({
        error: 'Bad Request',
        message: `Validation error: ${error.details.map(d => d.message).join(', ')}`
      });
    }

    // Generate unique event ID
    const eventId = uuidv4();

    // Create activity event object
    const activity = {
      id: eventId,
      userId: value.userId,
      eventType: value.eventType,
      timestamp: new Date(value.timestamp),
      payload: value.payload,
      receivedAt: new Date()
    };

    // Publish to RabbitMQ
    try {
      await publishMessage(activity);
    } catch (pubError) {
      console.error('Failed to publish message:', pubError);
      return res.status(503).json({
        error: 'Service Unavailable',
        message: 'Failed to queue the activity event. Please try again later.'
      });
    }

    // Return 202 Accepted
    res.status(202).json({
      message: 'Event successfully received and queued',
      eventId,
      timestamp: activity.receivedAt
    });

  } catch (err) {
    console.error('Unexpected error in createActivity:', err);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'An unexpected error occurred'
    });
  }
}

/**
 * GET /health - Health check endpoint
 */
function getHealth(req, res) {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date(),
    uptime: process.uptime()
  });
}

module.exports = {
  createActivity,
  getHealth,
  activitySchema
};
