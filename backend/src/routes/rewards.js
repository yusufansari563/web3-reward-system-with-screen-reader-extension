'use strict';

const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/auth');
const { rewardRateLimit } = require('../middleware/rateLimiter');
const rewardService = require('../services/rewardService');

router.use(authMiddleware);
router.use(rewardRateLimit);

/**
 * POST /api/rewards/claim
 * Claims a SOL reward for a given wallet address and session.
 */
router.post('/claim', async (req, res) => {
  try {
    const { walletAddress, sessionId } = req.body;

    if (!walletAddress || typeof walletAddress !== 'string' || walletAddress.trim().length === 0) {
      return res.status(400).json({ error: 'walletAddress is required and must be a non-empty string' });
    }

    const result = await rewardService.claimReward(walletAddress.trim(), sessionId);

    res.status(200).json({
      success: true,
      transactionHash: result.transactionHash,
      amountSol: result.amountSol,
      walletAddress: result.recipientAddress,
    });
  } catch (err) {
    console.error('[POST /api/rewards/claim] Error:', err.message);
    const status = err.message.includes('limit') ? 429 : 400;
    res.status(status).json({ error: err.message });
  }
});

/**
 * GET /api/rewards/status/:walletAddress
 * Returns the reward status for a given wallet address.
 */
router.get('/status/:walletAddress', async (req, res) => {
  try {
    const { walletAddress } = req.params;

    if (!walletAddress || walletAddress.trim().length === 0) {
      return res.status(400).json({ error: 'walletAddress parameter is required' });
    }

    const status = await rewardService.getStatus(walletAddress.trim());
    res.json(status);
  } catch (err) {
    console.error('[GET /api/rewards/status] Error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve reward status' });
  }
});

module.exports = router;
