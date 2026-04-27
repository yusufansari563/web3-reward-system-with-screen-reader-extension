'use strict';

const { v4: uuidv4 } = require('uuid');

// TODO: Replace in-memory Maps with a persistent database (e.g., PostgreSQL, MongoDB, Redis)
// for production deployments to survive server restarts and scale horizontally.

/** @type {Map<string, {receiptId: string, events: object[], timestamp: string}>} */
const eventStore = new Map();

/** @type {Map<string, Set<string>>} Daily unique user tracker: date string → Set of userIds */
const dailyUsers = new Map();

/** @type {Map<string, number>} Daily event counter: date string → count */
const dailyEventCount = new Map();

/**
 * Returns today's date as a YYYY-MM-DD string (UTC).
 * @returns {string}
 */
function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * djb2 hash — used to pseudonymize wallet addresses before storage.
 * @param {string} str - Input string.
 * @returns {string} Hex hash string.
 */
function hashString(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
    hash = hash >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Strips HTML tags from a string and truncates it to 500 characters.
 * @param {string} text - The raw text to sanitize.
 * @returns {string} Clean, truncated text.
 */
function sanitizeText(text) {
  if (!text) return '';
  return String(text)
    .replace(/<[^>]*>/g, '') // Strip HTML tags
    .trim()
    .slice(0, 500);
}

/**
 * Processes a batch of accessibility events submitted by a user.
 * Validates, sanitizes, and stores each event tagged to a pseudonymous userId.
 *
 * @param {string} walletAddress - The submitter's Solana wallet address.
 * @param {object[]} events - Array of accessibility event objects.
 * @param {string} sessionId - The session ID from the extension.
 * @returns {Promise<{receiptId: string, acceptedCount: number}>}
 */
async function processEvents(walletAddress, events, sessionId) {
  const receiptId = uuidv4();
  const userId = hashString(walletAddress);
  const today = getTodayKey();

  const processedEvents = [];

  for (const event of events) {
    if (!event.timestamp || !event.eventType || !event.schemaVersion) continue;

    processedEvents.push({
      ...event,
      text: sanitizeText(event.text),
      userId,
      walletAddress: undefined,
    });
  }

  eventStore.set(receiptId, {
    receiptId,
    events: processedEvents,
    sessionId,
    timestamp: new Date().toISOString(),
  });

  const currentCount = dailyEventCount.get(today) || 0;
  dailyEventCount.set(today, currentCount + processedEvents.length);

  const users = dailyUsers.get(today) || new Set();
  users.add(userId);
  dailyUsers.set(today, users);

  return { receiptId, acceptedCount: processedEvents.length };
}

/**
 * Returns aggregate statistics about events received today.
 * @returns {Promise<{date: string, totalEventsToday: number, uniqueUsersToday: number, totalReceipts: number}>}
 */
async function getTodayStats() {
  const today = getTodayKey();
  return {
    date: today,
    totalEventsToday: dailyEventCount.get(today) || 0,
    uniqueUsersToday: (dailyUsers.get(today) || new Set()).size,
    totalReceipts: eventStore.size,
  };
}

module.exports = { processEvents, getTodayStats, sanitizeText };
