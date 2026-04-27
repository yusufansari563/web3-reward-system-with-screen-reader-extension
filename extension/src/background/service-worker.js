// Background service worker for Web3 Screen Reader Reward extension
// Handles data publishing to backend and wallet communication

const BACKEND_API_URL = process.env.BACKEND_API_URL || 'http://localhost:3001';
const API_KEY = process.env.API_KEY || '';

const RETRY_DELAYS = [1000, 2000, 4000];
const MAX_BUFFER_SIZE = 200;

/**
 * Sends a POST request with exponential backoff retry logic.
 * @param {string} url - The URL to POST to.
 * @param {object} body - The JSON body to send.
 * @param {number} attempt - Current attempt number (0-indexed).
 * @returns {Promise<object>} The parsed JSON response.
 */
async function postWithRetry(url, body, attempt = 0) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    if (attempt < RETRY_DELAYS.length) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS[attempt]));
      return postWithRetry(url, body, attempt + 1);
    }
    throw error;
  }
}

/**
 * Fetches data from the backend with the API key header.
 * @param {string} url - The URL to GET.
 * @returns {Promise<object>} The parsed JSON response.
 */
async function apiFetch(url) {
  const response = await fetch(url, {
    headers: { 'x-api-key': API_KEY },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  return response.json();
}

/**
 * Reads buffered events from chrome.storage.local and publishes them to the backend.
 * @param {string} walletAddress - The user's Solana wallet address.
 * @returns {Promise<object>} The backend response.
 */
async function publishBufferedEvents(walletAddress) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(['eventBuffer', 'sessionId'], async (result) => {
      const events = result.eventBuffer || [];
      const sessionId = result.sessionId || generateSessionId();

      if (events.length === 0) {
        resolve({ success: true, eventsAccepted: 0, message: 'No events to publish' });
        return;
      }

      try {
        const response = await postWithRetry(`${BACKEND_API_URL}/api/data`, {
          walletAddress,
          events,
          sessionId,
          schemaVersion: '1.0',
        });

        // Clear published events from buffer
        chrome.storage.local.set({ eventBuffer: [] });

        // Update stats
        chrome.storage.local.get(['totalPublished'], (statsResult) => {
          const totalPublished = (statsResult.totalPublished || 0) + (response.eventsAccepted || events.length);
          chrome.storage.local.set({
            totalPublished,
            lastPublished: new Date().toISOString(),
          });
        });

        resolve({ success: true, ...response });
      } catch (error) {
        console.error('[ServiceWorker] Failed to publish events:', error.message);
        reject(error);
      }
    });
  });
}

/**
 * Generates a random 16-character hexadecimal session ID.
 * @returns {string} A random hex string.
 */
function generateSessionId() {
  return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

/**
 * Buffers incoming screen reader events into chrome.storage.local.
 * @param {Array} events - Array of accessibility event objects.
 * @returns {Promise<void>}
 */
async function bufferEvents(events) {
  return new Promise((resolve) => {
    chrome.storage.local.get(['eventBuffer'], (result) => {
      const existing = result.eventBuffer || [];
      const merged = [...existing, ...events].slice(-MAX_BUFFER_SIZE);
      chrome.storage.local.set({ eventBuffer: merged }, resolve);
    });
  });
}

// Listen for messages from content scripts and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) {
    sendResponse({ success: false, error: 'Invalid message format' });
    return false;
  }

  switch (message.type) {
    case 'SCREEN_READER_DATA': {
      const { payload } = message;
      if (!Array.isArray(payload) || payload.length === 0) {
        sendResponse({ success: false, error: 'Invalid payload: expected non-empty array' });
        return false;
      }

      bufferEvents(payload)
        .then(() => sendResponse({ success: true, buffered: payload.length }))
        .catch((err) => {
          console.error('[ServiceWorker] Buffer error:', err.message);
          sendResponse({ success: false, error: err.message });
        });

      return true; // Keep message channel open for async response
    }

    case 'PUBLISH_DATA': {
      chrome.storage.local.get(['walletAddress'], (result) => {
        const walletAddress = result.walletAddress;
        if (!walletAddress) {
          sendResponse({ success: false, error: 'No wallet address found. Please connect your wallet first.' });
          return;
        }

        publishBufferedEvents(walletAddress)
          .then((res) => sendResponse({ success: true, ...res }))
          .catch((err) => sendResponse({ success: false, error: err.message }));
      });
      return true;
    }

    case 'CONNECT_WALLET': {
      // Phantom injects window.solana only into web page contexts, not extension popups.
      // We relay the connection request into the active tab via scripting.executeScript.
      chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
        const tab = tabs[0];
        if (!tab || !tab.id) {
          sendResponse({ success: false, error: 'No active tab found. Open a webpage and try again.' });
          return;
        }

        // chrome:// and edge:// URLs cannot be scripted
        if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://') || tab.url.startsWith('edge://')) {
          sendResponse({ success: false, error: 'Cannot connect wallet on this page. Navigate to any website and try again.' });
          return;
        }

        try {
          // world: 'MAIN' is required — Phantom injects window.solana into the
          // page's main world, not the isolated content-script world.
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            world: 'MAIN',
            func: async () => {
              if (!window.solana?.isPhantom) {
                return { success: false, error: 'Phantom not found' };
              }
              try {
                const resp = await window.solana.connect();
                return { success: true, publicKey: resp.publicKey.toBase58() };
              } catch (err) {
                return { success: false, error: err.message };
              }
            },
          });

          const result = results?.[0]?.result;
          if (result?.success && result.publicKey) {
            chrome.storage.local.set({ walletAddress: result.publicKey }, () => {
              sendResponse({ success: true, type: 'WALLET_CONNECTED', publicKey: result.publicKey });
            });
          } else {
            sendResponse({ success: false, error: result?.error || 'Wallet connection failed' });
          }
        } catch (err) {
          console.error('[ServiceWorker] CONNECT_WALLET scripting error:', err.message);
          sendResponse({ success: false, error: err.message });
        }
      });
      return true;
    }

    case 'GET_REWARD_STATUS': {
      const { walletAddress } = message;
      if (!walletAddress) {
        sendResponse({ success: false, error: 'Wallet address required' });
        return false;
      }

      apiFetch(`${BACKEND_API_URL}/api/rewards/status/${walletAddress}`)
        .then((data) => sendResponse({ success: true, ...data }))
        .catch((err) => {
          console.error('[ServiceWorker] Reward status error:', err.message);
          sendResponse({ success: false, error: err.message });
        });

      return true;
    }

    case 'CLAIM_REWARD': {
      const { walletAddress: claimWallet, sessionId } = message;
      if (!claimWallet) {
        sendResponse({ success: false, error: 'Wallet address required' });
        return false;
      }

      postWithRetry(`${BACKEND_API_URL}/api/rewards/claim`, {
        walletAddress: claimWallet,
        sessionId: sessionId || generateSessionId(),
      })
        .then((data) => {
          // Update local reward total
          chrome.storage.local.get(['totalRewards'], (result) => {
            const newTotal = (parseFloat(result.totalRewards) || 0) + (data.amountSol || 0);
            chrome.storage.local.set({ totalRewards: newTotal.toString() });
          });
          sendResponse({ success: true, ...data });
        })
        .catch((err) => {
          console.error('[ServiceWorker] Claim reward error:', err.message);
          sendResponse({ success: false, error: err.message });
        });

      return true;
    }

    default:
      sendResponse({ success: false, error: `Unknown message type: ${message.type}` });
      return false;
  }
});

// Initialize storage defaults on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['totalPublished', 'totalRewards', 'sessionId'], (result) => {
    const defaults = {};
    if (result.totalPublished === undefined) defaults.totalPublished = 0;
    if (result.totalRewards === undefined) defaults.totalRewards = '0';
    if (!result.sessionId) defaults.sessionId = generateSessionId();
    if (Object.keys(defaults).length > 0) {
      chrome.storage.local.set(defaults);
    }
  });
});
