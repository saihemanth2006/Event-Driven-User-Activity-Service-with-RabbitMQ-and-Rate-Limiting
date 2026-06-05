/**
 * RabbitMQ Consumer Utility
 * Connects to RabbitMQ and consumes messages from the queue
 */

const amqp = require('amqplib');

let channel = null;
let connection = null;

const QUEUE_NAME = 'user_activities';

/**
 * Connect to RabbitMQ
 */
async function connect() {
  try {
    const rabbitmqUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
    
    connection = await amqp.connect(rabbitmqUrl);
    
    // Handle connection errors
    connection.on('error', (err) => {
      console.error('RabbitMQ connection error:', err);
      process.exit(1);
    });

    channel = await connection.createChannel();

    // Assert the queue
    await channel.assertQueue(QUEUE_NAME, {
      durable: true,
      autoDelete: false
    });

    // Set prefetch count for fairness
    await channel.prefetch(1);

    console.log(`Connected to RabbitMQ and listening on queue "${QUEUE_NAME}"`);
    return channel;
  } catch (error) {
    console.error('Failed to connect to RabbitMQ:', error.message);
    throw error;
  }
}

/**
 * Consume messages from queue
 */
async function consumeMessages(messageHandler) {
  try {
    if (!channel) {
      channel = await connect();
    }

    // Consume messages
    await channel.consume(QUEUE_NAME, async (msg) => {
      if (!msg) return;

      try {
        // Parse message
        const content = msg.content.toString();
        const message = JSON.parse(content);

        console.log(`Processing message ${message.id}...`);

        // Call the handler
        await messageHandler(message);

        // Acknowledge the message
        channel.ack(msg);
        console.log(`Message ${message.id} acknowledged and processed`);

      } catch (error) {
        console.error('Error processing message:', error.message);
        
        // Negative acknowledge and requeue
        channel.nack(msg, false, true);
        console.log('Message nacked and requeued');
      }
    });

  } catch (error) {
    console.error('Error consuming messages:', error.message);
    throw error;
  }
}

/**
 * Close connection
 */
async function closeConnection() {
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

module.exports = {
  connect,
  consumeMessages,
  closeConnection,
  QUEUE_NAME
};
