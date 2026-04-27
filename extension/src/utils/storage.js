/**
 * Chrome Storage utility wrapper.
 * Provides Promise-based access to chrome.storage.local.
 */

/**
 * Retrieves a value from chrome.storage.local.
 * @param {string} key - The storage key to read.
 * @returns {Promise<any>} Resolves with the stored value, or undefined if not found.
 */
function get(key) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get([key], (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(result[key]);
      }
    });
  });
}

/**
 * Stores a value in chrome.storage.local.
 * @param {string} key - The storage key to write.
 * @param {any} value - The value to store.
 * @returns {Promise<void>} Resolves when the write is complete.
 */
function set(key, value) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ [key]: value }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve();
      }
    });
  });
}

/**
 * Retrieves the user's statistics object from storage.
 * @returns {Promise<{totalPublished: number, totalRewards: number, lastPublished: string|null}>}
 */
async function getStats() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(['totalPublished', 'totalRewards', 'lastPublished'], (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve({
        totalPublished: result.totalPublished || 0,
        totalRewards: parseFloat(result.totalRewards) || 0,
        lastPublished: result.lastPublished || null,
      });
    });
  });
}

/**
 * Increments the total published events counter by a given amount.
 * @param {number} count - Number of events to add to the total.
 * @returns {Promise<void>}
 */
async function incrementPublished(count) {
  const current = (await get('totalPublished')) || 0;
  return set('totalPublished', current + count);
}

/**
 * Updates the total rewards earned by the user.
 * @param {number} amount - New total reward amount in SOL.
 * @returns {Promise<void>}
 */
function setRewards(amount) {
  return set('totalRewards', String(amount));
}

/**
 * Retrieves the user's data sharing consent status.
 * @returns {Promise<boolean>} True if consent was granted, false otherwise.
 */
async function getUserConsent() {
  const consent = await get('userConsent');
  return consent === true;
}

/**
 * Sets the user's data sharing consent status.
 * @param {boolean} value - True to grant consent, false to revoke.
 * @returns {Promise<void>}
 */
function setUserConsent(value) {
  return set('userConsent', Boolean(value));
}

/**
 * Retrieves the stored Solana wallet address.
 * @returns {Promise<string|undefined>} The wallet address, or undefined if not set.
 */
function getWalletAddress() {
  return get('walletAddress');
}

/**
 * Stores the user's Solana wallet address.
 * @param {string} addr - The Solana public key string to store.
 * @returns {Promise<void>}
 */
function setWalletAddress(addr) {
  return set('walletAddress', addr);
}
