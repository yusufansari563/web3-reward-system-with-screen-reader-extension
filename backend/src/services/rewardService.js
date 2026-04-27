'use strict';

const solanaService = require('./solanaService');
const config = require('../config');

// TODO: Replace in-memory Maps with a persistent database (e.g., PostgreSQL + Redis)
// for production deployments to ensure reward deduplication survives restarts.

/**
 * Reward history store: walletAddress → array of reward records.
 * @type {Map<string, Array<{sessionId: string, amountSol: number, txHash: string, timestamp: string}>>}
 */
const rewardHistory = new Map();

/** Set of already-claimed session IDs for deduplication. @type {Set<string>} */
const claimedSessions = new Set();

/**
 * Returns today's date as a YYYY-MM-DD string (UTC).
 * @returns {string}
 */
function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Counts how many rewards a user has claimed today.
 * @param {string} walletAddress - The user's wallet address.
 * @returns {boolean} True if the user has exceeded their daily limit.
 */
function hasExceededDailyLimit(walletAddress) {
  const history = rewardHistory.get(walletAddress) || [];
  const today = getTodayKey();
  const claimedToday = history.filter((r) => r.timestamp.startsWith(today)).length;
  return claimedToday >= config.maxRewardsPerDay;
}

/**
 * Claims a SOL reward for a user, subject to deduplication and daily limits.
 * @param {string} walletAddress - The recipient's Solana wallet address.
 * @param {string} sessionId - The session ID from the extension (used for deduplication).
 * @returns {Promise<{transactionHash: string, amountSol: number, recipientAddress: string, timestamp: string}>}
 * @throws {Error} If the session was already claimed, daily limit exceeded, or Solana transfer fails.
 */
async function claimReward(walletAddress, sessionId) {
  if (sessionId && claimedSessions.has(sessionId)) {
    throw new Error('This session has already been used to claim a reward.');
  }

  if (hasExceededDailyLimit(walletAddress)) {
    throw new Error(`Daily reward limit of ${config.maxRewardsPerDay} claims has been reached.`);
  }

  const result = await solanaService.sendReward(walletAddress, config.rewardAmountSol);

  if (sessionId) {
    claimedSessions.add(sessionId);
  }

  const history = rewardHistory.get(walletAddress) || [];
  history.push({
    sessionId: sessionId || null,
    amountSol: result.amountSol,
    txHash: result.transactionHash,
    timestamp: result.timestamp,
  });
  rewardHistory.set(walletAddress, history);

  return result;
}

/**
 * Returns the reward status for a given wallet address.
 * @param {string} walletAddress - The user's wallet address.
 * @returns {Promise<{pendingRewards: number, claimedToday: number, totalClaimed: number}>}
 */
async function getStatus(walletAddress) {
  const history = rewardHistory.get(walletAddress) || [];
  const today = getTodayKey();
  const claimedToday = history.filter((r) => r.timestamp.startsWith(today)).length;
  const totalClaimed = history.length;

  return {
    pendingRewards: 0,
    claimedToday,
    totalClaimed,
  };
}

module.exports = { claimReward, getStatus, hasExceededDailyLimit };
