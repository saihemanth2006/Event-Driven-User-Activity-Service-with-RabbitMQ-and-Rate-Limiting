/**
 * Consumer Worker
 * Main entry point for the activity consumer service
 */

require('dotenv').config();
const mongoose = require('mongoose');
const { consumeMessages, closeConnection } = require('./utils/rabbitmq');
const { processActivity } = require('./services/activityProcessor');

const DATABASE_URL = process.env.DATABASE_URL || 'mongodb://user:password@localhost:27017/activity_db?authSource=admin';

/**
 * Connect to MongoDB
 */
async function connectDatabase() {
  try {
    await mongoose.connect(DATABASE_URL, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      retryWrites: true,
      w: 'majority'
    });
    console.log('Connected to MongoDB');
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err.message);
    // If running in development, try a no-auth local fallback
    if (process.env.NODE_ENV === 'development' || process.env.DEV_ALLOW_NOAUTH === 'true') {
      const fallback = 'mongodb://localhost:27017/activity_db';
      console.warn('Attempting development fallback MongoDB URL:', fallback);
      try {
        await mongoose.connect(fallback, {
          useNewUrlParser: true,
          useUnifiedTopology: true
        });
        console.log('Connected to MongoDB (development fallback)');
        return;
      } catch (err2) {
        console.error('Development fallback failed:', err2.message);
      }
    }
    throw err;
  }
}

/**
 * Start the consumer worker
 */
async function startWorker() {
  try {
    console.log('Starting Consumer Worker...');

    // Connect to database
    await connectDatabase();

    // Start consuming messages
    await consumeMessages(async (message) => {
      await processActivity(message);
    });

    console.log('Consumer Worker is running and listening for messages...');

  } catch (err) {
    console.error('Failed to start consumer worker:', err.message);
    process.exit(1);
  }
}

/**
 * Graceful shutdown
 */
process.on('SIGTERM', async () => {
  console.log('SIGTERM signal received: shutting down consumer worker');
  try {
    await closeConnection();
    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
});

process.on('SIGINT', async () => {
  console.log('SIGINT signal received: shutting down consumer worker');
  try {
    await closeConnection();
    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
});

// Start the worker
startWorker();

module.exports = { startWorker };
