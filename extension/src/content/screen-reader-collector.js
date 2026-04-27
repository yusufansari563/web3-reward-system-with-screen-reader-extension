// Content script: collects ARIA/accessibility events from web pages
// Runs in the context of every web page

(function () {
  'use strict';

  const SCHEMA_VERSION = '1.0';
  const BATCH_INTERVAL_MS = 30000; // 30 seconds
  const MAX_BUFFER_SIZE = 50;
  const MAX_TEXT_LENGTH = 500;

  let eventBuffer = [];
  let isCollecting = false;
  let batchTimer = null;
  const sessionId = generateSessionId();

  /**
   * Generates a random 16-character hexadecimal session ID.
   * @returns {string}
   */
  function generateSessionId() {
    return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  }

  /**
   * djb2 hash function — converts a string to a hex hash for URL privacy.
   * @param {string} str - Input string to hash.
   * @returns {string} Hex string representation of hash.
   */
  function djb2Hash(str) {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
      hash = hash >>> 0; // Convert to unsigned 32-bit integer
    }
    return hash.toString(16).padStart(8, '0');
  }

  /**
   * Returns a privacy-safe hash of the current page URL.
   * @returns {string} Hash of current URL.
   */
  function getPageUrlHash() {
    try {
      return djb2Hash(window.location.href);
    } catch (e) {
      return 'unknown';
    }
  }

  /**
   * Truncates text to MAX_TEXT_LENGTH characters.
   * @param {string} text - Input text.
   * @returns {string} Truncated text.
   */
  function truncateText(text) {
    if (!text) return '';
    return String(text).slice(0, MAX_TEXT_LENGTH);
  }

  /**
   * Creates an accessibility event object from a DOM element.
   * @param {string} eventType - The type of accessibility event.
   * @param {Element} element - The DOM element that triggered the event.
   * @returns {object} The event object.
   */
  function createEvent(eventType, element) {
    return {
      timestamp: new Date().toISOString(),
      sessionId,
      pageUrl: getPageUrlHash(),
      eventType,
      ariaRole: element.getAttribute('role') || element.tagName.toLowerCase(),
      text: truncateText(
        element.getAttribute('aria-label') ||
        element.getAttribute('aria-describedby') ||
        element.textContent
      ),
      elementTag: element.tagName.toLowerCase(),
      schemaVersion: SCHEMA_VERSION,
    };
  }

  /**
   * Adds an event to the buffer and flushes if the buffer is full.
   * @param {object} event - The accessibility event to add.
   */
  function addEvent(event) {
    if (!isCollecting) return;
    eventBuffer.push(event);
    if (eventBuffer.length >= MAX_BUFFER_SIZE) {
      flushBuffer();
    }
  }

  /**
   * Sends buffered events to the background service worker and clears the buffer.
   */
  function flushBuffer() {
    if (eventBuffer.length === 0) return;

    const payload = [...eventBuffer];
    eventBuffer = [];

    try {
      if (!chrome.runtime?.id) return; // Extension context invalidated
      chrome.runtime.sendMessage({ type: 'SCREEN_READER_DATA', payload }, (response) => {
        if (chrome.runtime.lastError) {
          // Extension context may have been invalidated — stop collecting
          console.warn('[Collector] Runtime error:', chrome.runtime.lastError.message);
          stopCollection();
        }
      });
    } catch (e) {
      console.warn('[Collector] Could not send message:', e.message);
      stopCollection();
    }
  }

  /**
   * Stops event collection and clears timers.
   */
  function stopCollection() {
    isCollecting = false;
    if (batchTimer) {
      clearInterval(batchTimer);
      batchTimer = null;
    }
  }

  /**
   * Starts event collection and sets up the batch flush timer.
   */
  function startCollection() {
    isCollecting = true;
    if (!batchTimer) {
      batchTimer = setInterval(flushBuffer, BATCH_INTERVAL_MS);
    }
  }

  // MutationObserver to watch for ARIA/accessibility attribute changes
  const observer = new MutationObserver((mutations) => {
    if (!isCollecting) return;

    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        const el = mutation.target;
        const attr = mutation.attributeName;

        if (['aria-live', 'aria-label', 'aria-describedby', 'role'].includes(attr)) {
          addEvent(createEvent(`aria-attr-change:${attr}`, el));
        }
      } else if (mutation.type === 'childList') {
        // Check for new alert/status nodes
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          const role = node.getAttribute && node.getAttribute('role');
          if (role === 'alert' || role === 'status') {
            addEvent(createEvent(`role-insert:${role}`, node));
          }
          // Check aria-live regions
          if (node.getAttribute && node.getAttribute('aria-live')) {
            addEvent(createEvent('aria-live-insert', node));
          }
        }
      } else if (mutation.type === 'characterData') {
        // Text change inside aria-live region
        const parent = mutation.target.parentElement;
        if (parent && parent.getAttribute('aria-live')) {
          addEvent(createEvent('aria-live-text-change', parent));
        }
      }
    }
  });

  // Focus event listener
  document.addEventListener('focusin', (event) => {
    if (!isCollecting) return;
    const el = event.target;
    if (el && el.tagName) {
      addEvent(createEvent('focus', el));
    }
  }, true);

  /**
   * Checks user consent from chrome.storage and initializes collection if granted.
   */
  function initializeCollection() {
    try {
      if (!chrome.runtime?.id) return;

      chrome.storage.local.get(['userConsent'], (result) => {
        if (chrome.runtime.lastError) return;

        if (result.userConsent === true) {
          startCollection();
          observer.observe(document.body, {
            attributes: true,
            attributeFilter: ['aria-live', 'aria-label', 'aria-describedby', 'role'],
            childList: true,
            subtree: true,
            characterData: true,
          });
        }
      });
    } catch (e) {
      // chrome.storage not available — skip
    }
  }

  // Listen for toggle messages from popup
  try {
    if (chrome.runtime?.id) {
      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.type === 'TOGGLE_COLLECTION') {
          if (message.enabled) {
            startCollection();
            observer.observe(document.body, {
              attributes: true,
              attributeFilter: ['aria-live', 'aria-label', 'aria-describedby', 'role'],
              childList: true,
              subtree: true,
              characterData: true,
            });
          } else {
            stopCollection();
            observer.disconnect();
          }
          sendResponse({ success: true, collecting: message.enabled });
        }
        return false;
      });
    }
  } catch (e) {
    // Extension context unavailable
  }

  // Initialize on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeCollection);
  } else {
    initializeCollection();
  }
})();
