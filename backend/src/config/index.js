'use strict';

require('dotenv').config();

const SOLANA_RPC_URLS = {
  devnet: 'https://api.devnet.solana.com',
  testnet: 'https://api.testnet.solana.com',
  'mainnet-beta': 'https://api.mainnet-beta.solana.com',
};

const config = {
  port: parseInt(process.env.PORT, 10) || 3001,
  apiKey: process.env.API_KEY || '',
  solanaNetwork: process.env.SOLANA_NETWORK || 'devnet',
  solanaRpcUrl: SOLANA_RPC_URLS[process.env.SOLANA_NETWORK] || SOLANA_RPC_URLS.devnet,
  rewardWalletPrivateKey: process.env.REWARD_WALLET_PRIVATE_KEY || '',
  rewardAmountSol: parseFloat(process.env.REWARD_AMOUNT_SOL) || 0.001,
  maxRewardsPerDay: parseInt(process.env.MAX_REWARDS_PER_USER_PER_DAY, 10) || 5,
  corsOrigin: process.env.CORS_ORIGIN || '*',
};

module.exports = config;
