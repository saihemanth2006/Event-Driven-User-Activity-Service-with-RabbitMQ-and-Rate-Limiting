/**
 * Activity Model for Consumer
 * MongoDB schema for storing user activity events
 */

const mongoose = require('mongoose');

const activitySchema = new mongoose.Schema(
  {
    id: {
      type: String,
      unique: true,
      required: true,
      index: true
    },
    userId: {
      type: String,
      required: true,
      index: true
    },
    eventType: {
      type: String,
      required: true,
      index: true
    },
    timestamp: {
      type: Date,
      required: true,
      index: true
    },
    processedAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    }
  },
  {
    timestamps: true,
    collection: 'activities'
  }
);

// Compound indexes for efficient querying
activitySchema.index({ userId: 1, timestamp: -1 });
activitySchema.index({ eventType: 1, timestamp: -1 });

const Activity = mongoose.model('Activity', activitySchema);

module.exports = Activity;
