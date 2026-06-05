/**
 * Express API Server
 * Entry point for the activity ingestion API
 */

require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const rateLimiter = require('./middlewares/rateLimiter');
const { connectRabbitMQ, closeRabbitMQ } = require('./utils/rabbitmq');
const activityRoutes = require('./routes/activityRoutes');

const app = express();
const PORT = process.env.API_PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL || 'mongodb://user:password@localhost:27017/activity_db?authSource=admin';

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Apply rate limiter to the activities endpoint
app.use('/api/v1/activities', rateLimiter.middleware());

// Routes
app.use(activityRoutes);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message || 'An unexpected error occurred'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Route ${req.method} ${req.path} not found`
  });
});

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
 * Start the server
 */
async function startServer() {
  try {
    // Connect to database
    await connectDatabase();

    // Connect to RabbitMQ
    await connectRabbitMQ();

    // Start listening
    app.listen(PORT, () => {
      console.log(`API Server is running on http://localhost:${PORT}`);
      console.log('Health check: http://localhost:' + PORT + '/health');
    });

  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

/**
 * Graceful shutdown
 */
process.on('SIGTERM', async () => {
  console.log('SIGTERM signal received: closing HTTP server');
  try {
    await closeRabbitMQ();
    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
});

process.on('SIGINT', async () => {
  console.log('SIGINT signal received: closing HTTP server');
  try {
    await closeRabbitMQ();
    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
});

// Start the server
startServer();

module.exports = app;
