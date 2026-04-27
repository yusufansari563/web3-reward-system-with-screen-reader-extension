'use strict';

const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { dataRateLimit } = require('../middleware/rateLimiter');
const dataService = require('../services/dataService');

const REQUIRED_EVENT_FIELDS = ['timestamp', 'eventType', 'schemaVersion'];

/**
 * Validates a single accessibility event object.
 * @param {object} event - Event to validate.
 * @returns {{ valid: boolean, error?: string }}
 */
function validateEvent(event) {
  if (!event || typeof event !== 'object') {
    return { valid: false, error: 'Event must be an object' };
  }
  for (const field of REQUIRED_EVENT_FIELDS) {
    if (!event[field]) {
      return { valid: false, error: `Missing required field: ${field}` };
    }
  }
  if (event.schemaVersion !== '1.0') {
    return { valid: false, error: `Unsupported schema version: ${event.schemaVersion}` };
  }
  return { valid: true };
}

router.use(authMiddleware);
router.use(dataRateLimit);

/**
 * POST /api/data
 * Accepts a batch of accessibility events from the extension.
 */
router.post('/', async (req, res) => {
  try {
    const { walletAddress, events, sessionId, schemaVersion } = req.body;

    if (!walletAddress || typeof walletAddress !== 'string' || walletAddress.trim().length === 0) {
      return res.status(400).json({ error: 'walletAddress is required and must be a non-empty string' });
    }

    if (!Array.isArray(events) || events.length === 0 || events.length > 200) {
      return res.status(400).json({ error: 'events must be an array with 1 to 200 items' });
    }

    for (let i = 0; i < events.length; i++) {
      const { valid, error } = validateEvent(events[i]);
      if (!valid) {
        return res.status(400).json({ error: `Event at index ${i} is invalid: ${error}` });
      }
    }

    const result = await dataService.processEvents(walletAddress.trim(), events, sessionId);

    res.status(200).json({
      success: true,
      receiptId: result.receiptId,
      eventsAccepted: result.acceptedCount,
    });
  } catch (err) {
    console.error('[POST /api/data] Error:', err.message);
    res.status(500).json({ error: 'Failed to process events' });
  }
});

/**
 * GET /api/data/stats
 * Returns aggregate statistics about data received today.
 */
router.get('/stats', async (req, res) => {
  try {
    const stats = await dataService.getTodayStats();
    res.json(stats);
  } catch (err) {
    console.error('[GET /api/data/stats] Error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve stats' });
  }
});

module.exports = router;
