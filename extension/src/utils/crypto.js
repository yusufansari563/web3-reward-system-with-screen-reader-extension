/**
 * Cryptographic and hashing utilities for the extension.
 * All functions are pure (no side effects) and work without the Web Crypto API.
 */

/**
 * djb2 hash algorithm — converts a string to an unsigned 32-bit integer hash.
 * @param {string} str - The input string to hash.
 * @returns {number} Unsigned 32-bit integer hash value.
 */
function djb2(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
    hash = hash >>> 0; // Keep as unsigned 32-bit int
  }
  return hash;
}

/**
 * Hashes a string and returns a hex representation.
 * Useful for anonymizing page URLs.
 * @param {string} str - The string to hash.
 * @returns {string} 8-character hexadecimal hash string.
 */
function hashString(str) {
  return djb2(str).toString(16).padStart(8, '0');
}

/**
 * Creates a consistent pseudonymous ID for a wallet address.
 * Combines the wallet address with a stored salt to produce a stable, opaque identifier.
 * @param {string} walletAddress - The user's Solana public key string.
 * @param {string} [salt='default-salt'] - A stable salt value (load from chrome.storage in practice).
 * @returns {string} 16-character pseudonymous hex ID.
 */
function hashUserId(walletAddress, salt = 'default-salt') {
  const salted = `${salt}:${walletAddress}`;
  const part1 = djb2(salted).toString(16).padStart(8, '0');
  const part2 = djb2(salted + ':2').toString(16).padStart(8, '0');
  return part1 + part2;
}

/**
 * Generates a cryptographically random 16-character hexadecimal session ID.
 * Falls back to Math.random if crypto.getRandomValues is unavailable.
 * @returns {string} 16-character hex string.
 */
function generateSessionId() {
  try {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  }
}

/**
 * Truncates a wallet address to the standard "first4...last4" display format.
 * @param {string} address - Full wallet address string.
 * @returns {string} Truncated address, or the original if too short to truncate.
 */
function truncateAddress(address) {
  if (!address || address.length < 10) return address || '';
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}
