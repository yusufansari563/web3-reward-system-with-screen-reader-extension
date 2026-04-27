// Popup script for Web3 Screen Reader Reward extension
// Handles UI state, wallet connection, and communication with background service worker

(function () {
  'use strict';

  // ===== DOM References =====
  const statusDot = document.getElementById('statusDot');
  const errorAlert = document.getElementById('errorAlert');
  const errorMessage = document.getElementById('errorMessage');
  const closeAlert = document.getElementById('closeAlert');
  const successAlert = document.getElementById('successAlert');
  const successMessage = document.getElementById('successMessage');
  const closeSuccessAlert = document.getElementById('closeSuccessAlert');

  const walletDisconnected = document.getElementById('walletDisconnected');
  const walletConnected = document.getElementById('walletConnected');
  const walletAddressEl = document.getElementById('walletAddress');
  const connectWalletBtn = document.getElementById('connectWalletBtn');
  const disconnectWalletBtn = document.getElementById('disconnectWalletBtn');

  const collectionToggle = document.getElementById('collectionToggle');

  const totalPublishedEl = document.getElementById('totalPublished');
  const totalRewardsEl = document.getElementById('totalRewards');
  const pendingRewardsEl = document.getElementById('pendingRewards');
  const claimedTodayEl = document.getElementById('claimedToday');

  const publishBtn = document.getElementById('publishBtn');
  const claimRewardBtn = document.getElementById('claimRewardBtn');

  let currentWalletAddress = null;
  let statsInterval = null;

  // ===== Utility Functions =====

  /**
   * Truncates a wallet address to first4...last4 format.
   * @param {string} address - Full wallet address.
   * @returns {string} Truncated address.
   */
  function truncateAddress(address) {
    if (!address || address.length < 8) return address || '';
    return `${address.slice(0, 4)}...${address.slice(-4)}`;
  }

  /**
   * Shows an error alert with a given message.
   * @param {string} msg - Error message to display.
   */
  function showError(msg) {
    errorMessage.textContent = msg;
    errorAlert.style.display = 'flex';
    successAlert.style.display = 'none';
  }

  /**
   * Shows a success alert with a given message.
   * @param {string} msg - Success message to display.
   */
  function showSuccess(msg) {
    successMessage.textContent = msg;
    successAlert.style.display = 'flex';
    errorAlert.style.display = 'none';
  }

  /**
   * Hides all alert banners.
   */
  function hideAlerts() {
    errorAlert.style.display = 'none';
    successAlert.style.display = 'none';
  }

  // ===== Wallet UI =====

  /**
   * Updates the UI to reflect the connected wallet state.
   * @param {string} address - The connected wallet's public key.
   */
  function renderWalletConnected(address) {
    currentWalletAddress = address;
    walletAddressEl.textContent = truncateAddress(address);
    walletDisconnected.style.display = 'none';
    walletConnected.style.display = 'block';
    statusDot.classList.add('connected');
    claimRewardBtn.disabled = false;
  }

  /**
   * Updates the UI to reflect the disconnected wallet state.
   */
  function renderWalletDisconnected() {
    currentWalletAddress = null;
    walletDisconnected.style.display = 'block';
    walletConnected.style.display = 'none';
    statusDot.classList.remove('connected');
    claimRewardBtn.disabled = true;
  }

  // ===== Stats =====

  /**
   * Updates the stats display with values from chrome.storage.local.
   */
  function updateLocalStats() {
    chrome.storage.local.get(['totalPublished', 'totalRewards'], (result) => {
      if (chrome.runtime.lastError) return;
      totalPublishedEl.textContent = result.totalPublished || 0;
      const rewards = parseFloat(result.totalRewards) || 0;
      totalRewardsEl.textContent = rewards.toFixed(4);
    });
  }

  /**
   * Fetches reward status from the backend via the background service worker.
   */
  function fetchRewardStatus() {
    if (!currentWalletAddress) return;

    chrome.runtime.sendMessage(
      { type: 'GET_REWARD_STATUS', walletAddress: currentWalletAddress },
      (response) => {
        if (chrome.runtime.lastError || !response || !response.success) return;
        pendingRewardsEl.textContent = response.pendingRewards || 0;
        claimedTodayEl.textContent = response.claimedToday || 0;
        claimRewardBtn.disabled = (response.pendingRewards || 0) === 0;
      }
    );
  }

  // ===== Wallet Connection =====

  /**
   * Handles the Connect Wallet button click.
   * Delegates to background service worker which uses scripting.executeScript
   * to access window.solana in the active tab (Phantom is not available in popup context).
   */
  async function handleConnectWallet() {
    try {
      connectWalletBtn.disabled = true;
      connectWalletBtn.textContent = 'Connecting...';

      chrome.runtime.sendMessage({ type: 'CONNECT_WALLET' }, (response) => {
        connectWalletBtn.disabled = false;
        connectWalletBtn.innerHTML = '<span>🦋</span> Connect Phantom Wallet';

        if (chrome.runtime.lastError) {
          showError(chrome.runtime.lastError.message);
          return;
        }

        if (response?.success && response.publicKey) {
          renderWalletConnected(response.publicKey);
          showSuccess('Wallet connected successfully!');
          fetchRewardStatus();
        } else {
          const msg = response?.error || 'Failed to connect wallet.';
          // Guide user if Phantom is simply not installed
          if (msg === 'Phantom not found') {
            showError('Phantom wallet not detected. Please install it from https://phantom.app, then reload this page.');
          } else {
            showError(msg);
          }
        }
      });
    } catch (err) {
      connectWalletBtn.disabled = false;
      connectWalletBtn.innerHTML = '<span>🦋</span> Connect Phantom Wallet';
      showError(err.message || 'Failed to connect wallet. Please try again.');
    }
  }

  /**
   * Handles the Disconnect Wallet button click.
   */
  function handleDisconnectWallet() {
    chrome.storage.local.remove(['walletAddress'], () => {
      renderWalletDisconnected();
      pendingRewardsEl.textContent = '0';
      claimedTodayEl.textContent = '0';
      hideAlerts();
    });
  }

  // ===== Collection Toggle =====

  /**
   * Handles the data collection toggle switch change.
   */
  function handleToggleChange() {
    const enabled = collectionToggle.checked;

    chrome.storage.local.set({ userConsent: enabled }, () => {
      // Broadcast to all tabs
      chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) {
          try {
            chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_COLLECTION', enabled }, () => {
              // Ignore errors for tabs where content script isn't running
              void chrome.runtime.lastError;
            });
          } catch (e) {
            // Skip tabs that can't receive messages
          }
        }
      });
    });
  }

  // ===== Publish Data =====

  /**
   * Handles the Publish Data button click.
   * Sends buffered events to the backend via the background worker.
   */
  function handlePublishData() {
    if (!currentWalletAddress) {
      showError('Please connect your wallet before publishing data.');
      return;
    }

    publishBtn.disabled = true;
    publishBtn.textContent = '📤 Publishing...';

    chrome.runtime.sendMessage({ type: 'PUBLISH_DATA' }, (response) => {
      publishBtn.disabled = false;
      publishBtn.textContent = '📤 Publish Data';

      if (chrome.runtime.lastError) {
        showError(chrome.runtime.lastError.message);
        return;
      }

      if (response?.success) {
        const count = response.eventsAccepted || response.eventsAccepted === 0 ? response.eventsAccepted : '?';
        showSuccess(`Successfully published ${count} events!`);
        updateLocalStats();
      } else {
        showError(response?.error || 'Failed to publish data.');
      }
    });
  }

  // ===== Claim Reward =====

  /**
   * Handles the Claim Reward button click.
   */
  function handleClaimReward() {
    if (!currentWalletAddress) {
      showError('Please connect your wallet first.');
      return;
    }

    claimRewardBtn.disabled = true;
    claimRewardBtn.textContent = '💰 Claiming...';

    chrome.runtime.sendMessage(
      { type: 'CLAIM_REWARD', walletAddress: currentWalletAddress },
      (response) => {
        claimRewardBtn.disabled = false;
        claimRewardBtn.textContent = '💰 Claim Reward';

        if (chrome.runtime.lastError) {
          showError(chrome.runtime.lastError.message);
          return;
        }

        if (response?.success) {
          const amount = response.amountSol || 0;
          showSuccess(`Reward of ${amount} SOL sent! TX: ${truncateAddress(response.transactionHash || '')}`);
          updateLocalStats();
          fetchRewardStatus();
        } else {
          showError(response?.error || 'Failed to claim reward.');
        }
      }
    );
  }

  // ===== Initialization =====

  /**
   * Loads initial state from storage and renders the popup.
   */
  function initialize() {
    chrome.storage.local.get(['walletAddress', 'userConsent', 'totalPublished', 'totalRewards'], (result) => {
      if (chrome.runtime.lastError) return;

      if (result.walletAddress) {
        renderWalletConnected(result.walletAddress);
        fetchRewardStatus();
      } else {
        renderWalletDisconnected();
      }

      collectionToggle.checked = result.userConsent === true;

      totalPublishedEl.textContent = result.totalPublished || 0;
      const rewards = parseFloat(result.totalRewards) || 0;
      totalRewardsEl.textContent = rewards.toFixed(4);
    });

    // Refresh stats every 5 seconds
    statsInterval = setInterval(() => {
      updateLocalStats();
      if (currentWalletAddress) fetchRewardStatus();
    }, 5000);
  }

  // ===== Event Listeners =====
  connectWalletBtn.addEventListener('click', handleConnectWallet);
  disconnectWalletBtn.addEventListener('click', handleDisconnectWallet);
  collectionToggle.addEventListener('change', handleToggleChange);
  publishBtn.addEventListener('click', handlePublishData);
  claimRewardBtn.addEventListener('click', handleClaimReward);
  closeAlert.addEventListener('click', () => { errorAlert.style.display = 'none'; });
  closeSuccessAlert.addEventListener('click', () => { successAlert.style.display = 'none'; });

  // Cleanup interval when popup is closed
  window.addEventListener('unload', () => {
    if (statsInterval) clearInterval(statsInterval);
  });

  initialize();
})();
