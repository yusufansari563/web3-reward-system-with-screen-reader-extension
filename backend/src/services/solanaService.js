'use strict';

const {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  SystemProgram,
  LAMPORTS_PER_SOL,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');
const bs58 = require('bs58');
const config = require('../config');

/**
 * Creates and returns a new Solana RPC connection.
 * @returns {Connection} A confirmed-commitment Solana connection.
 */
function createConnection() {
  return new Connection(config.solanaRpcUrl, 'confirmed');
}

/**
 * Loads the reward distribution wallet Keypair from the base58-encoded private key in config.
 * NEVER logs the private key or exposes it in error messages.
 * @returns {Keypair} The reward distribution keypair.
 * @throws {Error} If the private key is missing or invalid.
 */
function loadRewardWallet() {
  if (!config.rewardWalletPrivateKey) {
    throw new Error('REWARD_WALLET_PRIVATE_KEY is not configured.');
  }

  try {
    const decoded = bs58.decode(config.rewardWalletPrivateKey);
    return Keypair.fromSecretKey(decoded);
  } catch (err) {
    throw new Error('Failed to load reward wallet: invalid private key format.');
  }
}

/**
 * Sends SOL tokens from the reward wallet to a recipient address.
 * @param {string} recipientAddress - The recipient's Solana public key string.
 * @param {number} amountSol - The amount of SOL to send.
 * @returns {Promise<{transactionHash: string, amountSol: number, recipientAddress: string, timestamp: string}>}
 * @throws {Error} If the address is invalid, funds are insufficient, or the network call fails.
 */
async function sendReward(recipientAddress, amountSol) {
  let recipientPublicKey;

  try {
    recipientPublicKey = new PublicKey(recipientAddress);
  } catch (err) {
    throw new Error(`Invalid recipient wallet address: ${recipientAddress}`);
  }

  const connection = createConnection();
  let rewardWallet;

  try {
    rewardWallet = loadRewardWallet();
  } catch (err) {
    throw err;
  }

  const lamports = Math.round(amountSol * LAMPORTS_PER_SOL);

  try {
    const balance = await connection.getBalance(rewardWallet.publicKey);
    if (balance < lamports + 5000) {
      throw new Error('Insufficient funds in reward wallet to complete the transfer.');
    }
  } catch (err) {
    if (err.message.includes('Insufficient funds')) throw err;
    throw new Error(`Network error while checking balance: ${err.message}`);
  }

  try {
    const transaction = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: rewardWallet.publicKey,
        toPubkey: recipientPublicKey,
        lamports,
      })
    );

    const txHash = await sendAndConfirmTransaction(connection, transaction, [rewardWallet]);

    return {
      transactionHash: txHash,
      amountSol,
      recipientAddress,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    if (err.message?.includes('Attempt to debit an account but found no record of a prior credit')) {
      throw new Error('Insufficient funds in reward wallet.');
    }
    throw new Error(`Transaction failed: ${err.message}`);
  }
}

/**
 * Gets the SOL balance of a wallet address.
 * @param {string} publicKeyStr - The Solana public key string.
 * @returns {Promise<number>} Balance in SOL.
 * @throws {Error} If the address is invalid or the network call fails.
 */
async function getWalletBalance(publicKeyStr) {
  try {
    const publicKey = new PublicKey(publicKeyStr);
    const connection = createConnection();
    const lamports = await connection.getBalance(publicKey);
    return lamports / LAMPORTS_PER_SOL;
  } catch (err) {
    throw new Error(`Failed to get wallet balance: ${err.message}`);
  }
}

/**
 * Fetches and returns the details of a confirmed transaction.
 * @param {string} txHash - The transaction signature (hash).
 * @returns {Promise<object>} The parsed transaction details.
 * @throws {Error} If the transaction is not found or the network call fails.
 */
async function verifyTransaction(txHash) {
  try {
    const connection = createConnection();
    const tx = await connection.getTransaction(txHash, { commitment: 'confirmed' });
    if (!tx) {
      throw new Error(`Transaction ${txHash} not found.`);
    }
    return tx;
  } catch (err) {
    throw new Error(`Failed to verify transaction: ${err.message}`);
  }
}

module.exports = { createConnection, sendReward, getWalletBalance, verifyTransaction };
