/**
 * Activity Routes
 */

const express = require('express');
const router = express.Router();
const { createActivity, getHealth } = require('../controllers/activityController');

/**
 * POST /api/v1/activities - Create a new activity event
 */
router.post('/api/v1/activities', createActivity);

/**
 * GET /health - Health check endpoint
 */
router.get('/health', getHealth);

module.exports = router;
