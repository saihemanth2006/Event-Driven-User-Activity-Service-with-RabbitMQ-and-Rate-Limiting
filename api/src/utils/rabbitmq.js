/**
 * RabbitMQ Connection and Publishing Utility
 */

const amqp = require('amqplib');

let channel = null;
let connection = null;

const QUEUE_NAME = 'user_activities';

/**
 * Connect to RabbitMQ and create/assert queue
 */
async function connectRabbitMQ() {
  try {
    const rabbitmqUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
    
    connection = await amqp.connect(rabbitmqUrl);
    channel = await connection.createChannel();

    // Assert the queue (create if it doesn't exist)
    await channel.assertQueue(QUEUE_NAME, {
      durable: true, // Survive RabbitMQ restart
      autoDelete: false
    });

    console.log(`Connected to RabbitMQ and queue "${QUEUE_NAME}" asserted`);
    return channel;
  } catch (error) {
    console.error('Failed to connect to RabbitMQ:', error.message);
    throw error;
  }
}

/**
 * Publish a message to RabbitMQ queue
 */
async function publishMessage(message) {
  try {
    if (!channel) {
      channel = await connectRabbitMQ();
    }

    const messageBuffer = Buffer.from(JSON.stringify(message));
    const published = channel.sendToQueue(QUEUE_NAME, messageBuffer, {
      persistent: true, // Message persists to disk
      contentType: 'application/json'
    });

    if (!published) {
      throw new Error('Failed to publish message to queue');
    }

    return true;
  } catch (error) {
    console.error('Error publishing message to RabbitMQ:', error.message);
    throw error;
  }
}

/**
 * Close RabbitMQ connection
 */
async function closeRabbitMQ() {
  try {
    if (channel) {
      await channel.close();
    }
    if (connection) {
      await connection.close();
    }
    console.log('RabbitMQ connection closed');
  } catch (error) {
    console.error('Error closing RabbitMQ connection:', error.message);
  }
}

/**
 * Get current channel
 */
function getChannel() {
  return channel;
}

/**
 * Check if connected
 */
function isConnected() {
  return channel !== null;
}

module.exports = {
  connectRabbitMQ,
  publishMessage,
  closeRabbitMQ,
  getChannel,
  isConnected,
  QUEUE_NAME
};
