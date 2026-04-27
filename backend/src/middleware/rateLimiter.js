'use strict';

const rateLimit = require('express-rate-limit');

/**
 * Rate limiter for data submission endpoints.
 * Allows 100 requests per 15 minutes per IP.
 */
const dataRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: 'Too many requests. Please wait before submitting more data.',
      retryAfter: Math.ceil(req.rateLimit.resetTime / 1000),
    });
  },
});

/**
 * Rate limiter for reward claim endpoints.
 * Allows 10 requests per hour per IP.
 */
const rewardRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: 'Too many reward requests. Please try again later.',
      retryAfter: Math.ceil(req.rateLimit.resetTime / 1000),
    });
  },
});

module.exports = { dataRateLimit, rewardRateLimit };
