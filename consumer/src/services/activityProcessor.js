/**
 * Activity Processor Service
 * Processes and stores activity events from RabbitMQ
 */

const Activity = require('../models/Activity');

/**
 * Process an activity event
 * @param {Object} message - The activity message from RabbitMQ
 */
async function processActivity(message) {
  try {
    // Validate message structure
    if (!message.id || !message.userId || !message.eventType || !message.timestamp) {
      throw new Error('Invalid message format: missing required fields');
    }

    // Create activity document
    const activity = new Activity({
      id: message.id,
      userId: message.userId,
      eventType: message.eventType,
      timestamp: new Date(message.timestamp),
      payload: message.payload || {},
      processedAt: new Date()
    });

    // Save to database
    const savedActivity = await activity.save();
    
    console.log(`Activity ${message.id} saved to database`);
    return savedActivity;

  } catch (error) {
    console.error('Error processing activity:', error.message);
    throw error;
  }
}

/**
 * Batch process multiple activities (optional, for future optimization)
 */
async function batchProcessActivities(messages) {
  try {
    const results = await Activity.insertMany(messages, { ordered: false });
    console.log(`Batch inserted ${results.length} activities`);
    return results;
  } catch (error) {
    console.error('Error in batch processing:', error.message);
    throw error;
  }
}

/**
 * Get activity statistics
 */
async function getActivityStats() {
  try {
    const totalCount = await Activity.countDocuments();
    const eventTypeStats = await Activity.aggregate([
      {
        $group: {
          _id: '$eventType',
          count: { $sum: 1 }
        }
      }
    ]);
    
    return {
      totalActivities: totalCount,
      eventTypeStats
    };
  } catch (error) {
    console.error('Error getting activity stats:', error.message);
    throw error;
  }
}

module.exports = {
  processActivity,
  batchProcessActivities,
  getActivityStats
};
