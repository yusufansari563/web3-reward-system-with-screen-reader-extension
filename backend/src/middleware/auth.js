'use strict';

const config = require('../config');

/**
 * Timing-safe string comparison to prevent timing attacks on API key validation.
 * Compares two strings character by character in constant time.
 * @param {string} a - First string.
 * @param {string} b - Second string.
 * @returns {boolean} True if strings are equal.
 */
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const maxLen = Math.max(a.length, b.length);
  const paddedA = a.padEnd(maxLen, '\0');
  const paddedB = b.padEnd(maxLen, '\0');

  let mismatch = a.length !== b.length ? 1 : 0;
  for (let i = 0; i < maxLen; i++) {
    mismatch |= paddedA.charCodeAt(i) ^ paddedB.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Express middleware that validates the x-api-key header.
 * Uses constant-time comparison to prevent timing attacks.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function authMiddleware(req, res, next) {
  const provided = req.headers['x-api-key'];

  if (!provided || !config.apiKey) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!timingSafeEqual(provided, config.apiKey)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

module.exports = authMiddleware;
