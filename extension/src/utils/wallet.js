/**
 * Phantom wallet integration utilities.
 * These functions interact with the window.solana Phantom provider.
 * Must be run in a context with access to the window object (popup).
 */

/**
 * Checks whether the Phantom wallet browser extension is installed.
 * @returns {boolean} True if Phantom is available, false otherwise.
 */
function isPhantomInstalled() {
  return Boolean(window.solana?.isPhantom);
}

/**
 * Connects to the Phantom wallet and returns the user's public key string.
 * @returns {Promise<string>} The connected wallet's public key in base58 format.
 * @throws {Error} If Phantom is not installed or the user rejects the connection.
 */
async function connectPhantom() {
  if (!isPhantomInstalled()) {
    throw new Error('Phantom wallet is not installed. Visit https://phantom.app to install it.');
  }

  try {
    const response = await window.solana.connect();
    return response.publicKey.toBase58();
  } catch (err) {
    if (err.code === 4001) {
      throw new Error('Connection rejected by user.');
    }
    throw new Error(`Failed to connect Phantom: ${err.message}`);
  }
}

/**
 * Signs an arbitrary message string using the Phantom wallet.
 * Useful for authenticating with the backend without exposing the private key.
 * @param {string} message - The plaintext message to sign.
 * @returns {Promise<{signature: Uint8Array, publicKey: string}>} The signature and public key.
 * @throws {Error} If Phantom is not connected or signing fails.
 */
async function signMessage(message) {
  if (!isPhantomInstalled() || !window.solana.isConnected) {
    throw new Error('Phantom wallet is not connected.');
  }

  try {
    const encodedMessage = new TextEncoder().encode(message);
    const { signature, publicKey } = await window.solana.signMessage(encodedMessage, 'utf8');
    return {
      signature,
      publicKey: publicKey.toBase58(),
    };
  } catch (err) {
    if (err.code === 4001) {
      throw new Error('Message signing rejected by user.');
    }
    throw new Error(`Failed to sign message: ${err.message}`);
  }
}

/**
 * Retrieves the SOL balance for a given wallet address.
 * @param {string} publicKeyStr - The Solana public key string.
 * @param {object} connection - A @solana/web3.js Connection instance.
 * @returns {Promise<number>} The balance in SOL (not lamports).
 * @throws {Error} If the public key is invalid or the network call fails.
 */
async function getBalance(publicKeyStr, connection) {
  if (!connection) {
    throw new Error('A Solana Connection instance is required.');
  }

  try {
    // Dynamically import PublicKey to avoid bundling issues in non-webpack contexts
    const { PublicKey } = await import('@solana/web3.js');
    const publicKey = new PublicKey(publicKeyStr);
    const lamports = await connection.getBalance(publicKey);
    return lamports / 1e9; // Convert lamports to SOL
  } catch (err) {
    throw new Error(`Failed to get balance: ${err.message}`);
  }
}
