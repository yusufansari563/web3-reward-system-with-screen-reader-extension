# Web3 Screen Reader Reward Extension

Earn **Solana (SOL) tokens** by anonymously contributing browser accessibility data. A Chrome extension silently captures ARIA/screen-reader events as you browse and submits them to a backend that distributes SOL rewards to your Phantom wallet.

```
┌─────────────────────────────────────────────────────────────┐
│                     Chrome Browser                          │
│                                                             │
│  ┌──────────────────┐     ┌──────────────────────────────┐  │
│  │  Content Script  │────▶│   Background Service Worker  │  │
│  │  (ARIA capture)  │     │   - Buffers events           │  │
│  │  - MutationObs.  │     │   - Publishes to backend     │  │
│  │  - focus events  │     │   - Manages wallet state     │  │
│  └──────────────────┘     └───────────────┬──────────────┘  │
│                                           │                 │
│  ┌──────────────────┐                     │                 │
│  │  Popup UI        │─────────────────────┘                 │
│  │  - Wallet UI     │                                       │
│  │  - Stats display │                                       │
│  │  - Publish/Claim │                                       │
│  └──────────────────┘                                       │
└───────────────────────────┬─────────────────────────────────┘
                            │ HTTPS + x-api-key
                            ▼
┌─────────────────────────────────────────────────────────────┐
│              Backend (Node.js / Express)                    │
│                                                             │
│  POST /api/data           ──▶  Validate & store events      │
│  POST /api/rewards/claim  ──▶  Send SOL via Solana RPC      │
│  GET  /api/rewards/status ──▶  Check reward balance         │
└───────────────────────────┬─────────────────────────────────┘
                            │ Solana RPC
                            ▼
              ┌─────────────────────────┐
              │   Solana Blockchain     │
              │   (devnet for testing)  │
              └─────────────────────────┘
```

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Get a Solana Devnet Wallet](#2-get-a-solana-devnet-wallet)
3. [Clone & Install Dependencies](#3-clone--install-dependencies)
4. [Configure the Backend](#4-configure-the-backend)
5. [Configure the Extension](#5-configure-the-extension)
6. [Build the Extension](#6-build-the-extension)
7. [Load the Extension in Chrome](#7-load-the-extension-in-chrome)
8. [Start the Backend Server](#8-start-the-backend-server)
9. [Using the Extension](#9-using-the-extension)
10. [Environment Variables Reference](#10-environment-variables-reference)
11. [API Endpoints](#11-api-endpoints)
12. [Project Structure](#12-project-structure)
13. [Troubleshooting](#13-troubleshooting)
14. [Security Notes](#14-security-notes)

---

## 1. Prerequisites

Install the following tools before you begin:

| Tool | Version | Download |
|------|---------|----------|
| **Node.js** | v18 or higher | https://nodejs.org |
| **npm** | comes with Node.js | — |
| **Google Chrome** | v109 or higher | https://www.google.com/chrome |
| **Phantom Wallet** | latest | https://phantom.app |

> **How to check your Node.js version:**
> ```bash
> node --version   # should print v18.x.x or higher
> npm --version    # should print 9.x.x or higher
> ```

---

## 2. Get a Solana Devnet Wallet

The backend needs a **reward distribution wallet** — a Solana wallet that holds SOL and sends it to users. For development, we use **devnet** (free test SOL, no real money).

### Option A — Use Phantom (recommended for beginners)

1. Install the [Phantom extension](https://phantom.app) in Chrome
2. Create a new wallet and **save your seed phrase securely offline**
3. Open Phantom → Settings ⚙️ → Developer Settings → Enable **Testnet Mode**
4. Switch network to **Devnet**
5. Copy your wallet's public address (the string starting with a letter/number, ~44 chars)

### Option B — Use Solana CLI

```bash
# Install Solana CLI
sh -c "$(curl -sSfL https://release.solana.com/stable/install)"

# Generate a new keypair (saves to ~/.config/solana/id.json)
solana-keygen new --outfile ~/.config/solana/reward-wallet.json

# Get your public address
solana address --keypair ~/.config/solana/reward-wallet.json

# Airdrop free devnet SOL (run this 2–3 times to get enough)
solana airdrop 2 $(solana address --keypair ~/.config/solana/reward-wallet.json) --url devnet
```

### Get the private key in base58 format (needed for `.env`)

```bash
# This prints the base58-encoded private key — keep it secret!
node -e "
const fs = require('fs');
const key = JSON.parse(fs.readFileSync('$HOME/.config/solana/reward-wallet.json'));
const bs58 = require('bs58');
// install bs58 first: npm install -g bs58
console.log(bs58.encode(Buffer.from(key)));
"
```

Or in the `backend/` folder after installing dependencies:

```bash
cd backend
node -e "
const bs58 = require('bs58');
const fs = require('fs');
const key = JSON.parse(fs.readFileSync(process.env.HOME + '/.config/solana/reward-wallet.json'));
console.log('Private key (base58):', bs58.encode(Buffer.from(key)));
"
```

> ⚠️ **Never share your private key or commit it to git.**

---

## 3. Clone & Install Dependencies

This is an **npm workspaces monorepo** — one `npm install` from the root installs dependencies for both `extension/` and `backend/`.

```bash
# Clone the repository
git clone <repo-url>
cd web3-reward-system-with-screen-reader-extension

# Install ALL dependencies for both packages in one command
npm install
```

> ✅ You should **never** need to `cd` into `extension/` or `backend/` just to run `npm install`.

---

## 4. Configure the Backend

```bash
cd backend
cp .env.example .env
```

Open `backend/.env` in a text editor and fill in each value:

```env
PORT=3001
API_KEY=                          # ← generate this (see below)
SOLANA_NETWORK=devnet
REWARD_WALLET_PRIVATE_KEY=        # ← base58 private key from Step 2
REWARD_AMOUNT_SOL=0.001
MAX_REWARDS_PER_USER_PER_DAY=5
CORS_ORIGIN=chrome-extension://   # ← fill in after Step 7
```

**Generate a secure API key** (run this in your terminal):

```bash
# macOS / Linux
openssl rand -hex 32

# Windows PowerShell
[System.Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower()
```

Copy the output and paste it as the value of `API_KEY`. You'll need the same value in the extension `.env` too.

---

## 5. Configure the Extension

```bash
cd extension
cp .env.example .env
```

Open `extension/.env` and fill in:

```env
BACKEND_API_URL=http://localhost:3001   # URL of your backend (use localhost for local dev)
API_KEY=                                # ← same API_KEY you used in backend/.env
SOLANA_NETWORK=devnet
```

> The `API_KEY` in both `.env` files **must match exactly**.

---

## 6. Build the Extension

```bash
cd extension
npm run build
```

This compiles all source files into the `extension/dist/` folder. You should see:

```
webpack compiled successfully
```

> Or from the **monorepo root**:
> ```bash
> npm run build
> ```
>
> For development with live reload on file changes:
> ```bash
> npm run dev:extension
> ```

---

## 7. Load the Extension in Chrome

1. Open Chrome and go to: **`chrome://extensions/`**
2. Toggle **Developer mode** ON (switch in the top-right corner)
3. Click **"Load unpacked"**
4. Navigate to and select the **`extension/dist/`** folder
5. The extension appears in your list with a 🔊 purple icon

**Copy your Extension ID** — you'll see it under the extension name, e.g.:
```
ID: abcdefghijklmnopqrstuvwxyz123456
```

6. Go back to `backend/.env` and update `CORS_ORIGIN`:
```env
CORS_ORIGIN=chrome-extension://abcdefghijklmnopqrstuvwxyz123456
```

7. Restart the backend server (Ctrl+C and run again) to apply the CORS change.

> 📌 After any code change, run `npm run build` again and click the **↺ reload** icon on `chrome://extensions/`.

---

## 8. Start the Backend Server

```bash
cd backend
npm run dev        # development mode — auto-restarts on file changes
# or
npm start          # production mode
```

> Or from the **monorepo root**:
> ```bash
> npm run dev:backend    # development
> npm run start:backend  # production
> ```

You should see:
```
Server running on port 3001, Solana network: devnet
```

Verify it's working:
```bash
curl http://localhost:3001/health
# {"status":"ok","timestamp":"..."}
```

---

## 9. Using the Extension

### First-time setup

1. Open any regular webpage (e.g. https://google.com)
   > The extension cannot access `chrome://` pages — always be on a normal website
2. Click the 🔊 extension icon in your Chrome toolbar
3. Click **"Connect Phantom Wallet"**
   - Phantom's approval popup will appear — click **Connect**
   - Your wallet address (truncated) will appear in the popup
4. Toggle **"Share Accessibility Data"** ON to start collecting

### Collecting & Publishing Data

- The extension **automatically collects** ARIA/accessibility events as you browse
- Events are buffered locally; click **"Publish Data"** to send them to the backend
- Data is automatically published every 30 seconds or when 50 events accumulate

### Claiming Rewards

1. Make sure your wallet is connected and data has been published
2. Click **"Claim Reward"** in the popup
3. The backend sends SOL to your connected wallet
4. You'll see a transaction hash confirming the transfer

### Checking your balance

Open Phantom → your balance will update after claiming.  
You can also verify on the Solana devnet explorer:
```
https://explorer.solana.com/address/<YOUR_WALLET_ADDRESS>?cluster=devnet
```

---

## 10. Environment Variables Reference

### Backend — `backend/.env`

| Variable | Required | Description | Example |
|---|---|---|---|
| `PORT` | No | Port the server listens on | `3001` |
| `API_KEY` | ✅ Yes | Secret key for extension→backend auth | `a3f9...` (32 hex chars) |
| `SOLANA_NETWORK` | No | Blockchain network | `devnet` |
| `REWARD_WALLET_PRIVATE_KEY` | ✅ Yes | Base58 private key of reward wallet | `5Jwt...` |
| `REWARD_AMOUNT_SOL` | No | SOL sent per reward claim | `0.001` |
| `MAX_REWARDS_PER_USER_PER_DAY` | No | Daily claim cap per wallet | `5` |
| `CORS_ORIGIN` | No | Chrome extension origin for CORS | `chrome-extension://abc...` |

### Extension — `extension/.env`

| Variable | Required | Description | Example |
|---|---|---|---|
| `BACKEND_API_URL` | ✅ Yes | Base URL of your backend | `http://localhost:3001` |
| `API_KEY` | ✅ Yes | Must match backend `API_KEY` | `a3f9...` |
| `SOLANA_NETWORK` | No | Network label (informational) | `devnet` |

---

## 11. API Endpoints

All endpoints require the header: `x-api-key: <your API key>`

### `GET /health`
```bash
curl http://localhost:3001/health
```
Returns: `{ "status": "ok", "timestamp": "..." }`

### `POST /api/data` — Submit accessibility events
```bash
curl -X POST http://localhost:3001/api/data \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d '{
    "walletAddress": "YourSolanaPublicKey...",
    "sessionId": "abc123def456abcd",
    "schemaVersion": "1.0",
    "events": [
      {
        "timestamp": "2024-01-01T00:00:00.000Z",
        "eventType": "focus",
        "ariaRole": "button",
        "text": "Submit form",
        "elementTag": "button",
        "schemaVersion": "1.0"
      }
    ]
  }'
```
Returns: `{ "success": true, "receiptId": "uuid", "eventsAccepted": 1 }`

### `POST /api/rewards/claim` — Claim a SOL reward
```bash
curl -X POST http://localhost:3001/api/rewards/claim \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d '{ "walletAddress": "YourSolanaPublicKey...", "sessionId": "abc123def456abcd" }'
```
Returns: `{ "success": true, "transactionHash": "...", "amountSol": 0.001 }`

### `GET /api/rewards/status/:walletAddress`
```bash
curl http://localhost:3001/api/rewards/status/YourSolanaPublicKey \
  -H "x-api-key: YOUR_API_KEY"
```
Returns: `{ "pendingRewards": 0, "claimedToday": 2, "totalClaimed": 10 }`

---

## 12. Project Structure

```
web3-reward-system-with-screen-reader-extension/
│
├── extension/                          # Chrome Extension (Manifest V3)
│   ├── manifest.json                   # Extension config & permissions
│   ├── package.json
│   ├── webpack.config.js               # Bundles src/ → dist/
│   ├── .env.example                    # Copy to .env and fill in values
│   ├── icons/                          # Extension icons (16/48/128px)
│   ├── src/
│   │   ├── background/
│   │   │   └── service-worker.js       # Buffers events, calls backend, handles wallet
│   │   ├── content/
│   │   │   └── screen-reader-collector.js  # Captures ARIA events on every page
│   │   ├── popup/
│   │   │   ├── index.html              # Popup HTML
│   │   │   ├── popup.css               # Dark-themed styles
│   │   │   └── popup.js               # Wallet connect UI & stats
│   │   └── utils/
│   │       ├── crypto.js               # Hashing utilities
│   │       ├── storage.js              # chrome.storage wrappers
│   │       └── wallet.js               # Phantom interaction helpers
│   └── dist/                           # Built output — load THIS in Chrome
│
└── backend/                            # Node.js / Express API
    ├── package.json
    ├── .env.example                    # Copy to .env and fill in values
    └── src/
        ├── server.js                   # Express app entry point
        ├── config/index.js             # Loads all env vars with defaults
        ├── middleware/
        │   ├── auth.js                 # API key validation
        │   └── rateLimiter.js          # Rate limiting (100/15min for data, 10/hr for rewards)
        ├── routes/
        │   ├── data.js                 # POST /api/data, GET /api/data/stats
        │   └── rewards.js              # POST /api/rewards/claim, GET /api/rewards/status
        └── services/
            ├── dataService.js          # Validates, sanitizes, stores events
            ├── solanaService.js        # Sends SOL via Solana RPC
            └── rewardService.js        # Reward logic, dedup, daily limits
```

---

## 13. Troubleshooting

### ❌ "Phantom wallet not detected"
- Make sure Phantom is installed: https://phantom.app
- Make sure you are on a **regular webpage** (e.g. https://google.com), not a `chrome://` page
- Reload the extension at `chrome://extensions/` after installing Phantom

### ❌ "Cannot connect wallet on this page"
- Navigate to any `http://` or `https://` website first, then click Connect

### ❌ Extension not showing in toolbar
- Go to `chrome://extensions/` → check if the extension is enabled
- Click the puzzle piece 🧩 icon in Chrome's toolbar → pin the extension

### ❌ "Failed to publish data" / network error
- Make sure the backend is running: `cd backend && npm run dev`
- Check that `BACKEND_API_URL` in `extension/.env` matches your backend URL
- Check that `API_KEY` in both `.env` files is identical
- Rebuild the extension after changing `.env`: `cd extension && npm run build`

### ❌ "Unauthorized" (401) from backend
- The `API_KEY` in `extension/.env` and `backend/.env` must be exactly the same
- Rebuild the extension after any `.env` change

### ❌ Reward claim fails with "insufficient funds"
- Your reward wallet is out of devnet SOL — run an airdrop:
  ```bash
  solana airdrop 2 <REWARD_WALLET_ADDRESS> --url devnet
  ```

### ❌ Extension changes not reflected after editing source
1. Run `npm run build` in the `extension/` folder
2. Go to `chrome://extensions/`
3. Click the **↺** (reload) button on the extension card

### ❌ "Could not load icon" on Chrome
- Make sure `extension/dist/icons/` contains `icon16.png`, `icon48.png`, `icon128.png`
- Run `npm run build` again — the webpack config copies them automatically

---

## 14. Security Notes

- 🔒 **Never commit `.env` files** — they contain secrets. Both are in `.gitignore`.
- 🔑 **Private key stays server-side** — the reward wallet private key is only in `backend/.env`, never in the extension.
- 🧪 **Always test on devnet first** — switch `SOLANA_NETWORK=mainnet-beta` only when you're ready for production.
- 🛡️ **API key in extension build** — the `API_KEY` is embedded at build time by webpack. Treat it as a semi-public client secret; rotate it periodically.
- 🙈 **Privacy by design** — page URLs are hashed client-side before transmission; wallet addresses are pseudonymized in event logs.
- ⏱️ **Rate limiting** — data endpoint: 100 req/15 min per IP; rewards endpoint: 10 req/hr per IP.

---

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m "feat: describe your change"`
4. Push and open a pull request

> **For production:** Replace the in-memory `Map` stores in `dataService.js` and `rewardService.js` with a persistent database (PostgreSQL, MongoDB, or Redis).


```
┌─────────────────────────────────────────────────────────────┐
│                     Chrome Browser                          │
│                                                             │
│  ┌──────────────────┐     ┌──────────────────────────────┐  │
│  │  Content Script  │────▶│   Background Service Worker  │  │
│  │  (screen-reader- │     │   (service-worker.js)        │  │
│  │  collector.js)   │     │   - Buffers events           │  │
│  │  - ARIA events   │     │   - Publishes to backend     │  │
│  │  - MutationObs.  │     │   - Manages wallet state     │  │
│  └──────────────────┘     └───────────────┬──────────────┘  │
│                                           │                 │
│  ┌──────────────────┐                     │                 │
│  │  Popup UI        │─────────────────────┘                 │
│  │  (popup.js)      │                                       │
│  │  - Wallet UI     │                                       │
│  │  - Stats display │                                       │
│  │  - Publish/Claim │                                       │
│  └──────────────────┘                                       │
└───────────────────────────────┬─────────────────────────────┘
                                │ HTTPS + x-api-key
                                ▼
┌─────────────────────────────────────────────────────────────┐
│                     Backend (Node.js / Express)             │
│                                                             │
│  POST /api/data          ──▶  dataService.processEvents()   │
│  GET  /api/data/stats    ──▶  dataService.getTodayStats()   │
│  POST /api/rewards/claim ──▶  rewardService.claimReward()   │
│  GET  /api/rewards/status/:addr ▶ rewardService.getStatus() │
│                                           │                 │
│                                           ▼                 │
│                              solanaService.sendReward()     │
│                                           │                 │
└───────────────────────────────────────────┼─────────────────┘
                                            │ Solana RPC
                                            ▼
                              ┌─────────────────────────┐
                              │   Solana Blockchain     │
                              │   (devnet / mainnet)    │
                              └─────────────────────────┘
```

## Prerequisites

- **Node.js** v18+ and npm
- **Google Chrome** v109+ (Manifest V3 support)
- **Phantom Wallet** browser extension
- A funded Solana wallet for reward distribution (devnet SOL for testing)

## Setup

### 1. Clone & Install

```bash
git clone <repo-url>
cd web3-reward-system-with-screen-reader-extension

# Install extension dependencies
cd extension
npm install

# Install backend dependencies
cd ../backend
npm install
```

### 2. Configure the Backend

```bash
cd backend
cp .env.example .env
```

Edit `.env` with your values (see [Environment Variables](#environment-variables)).

Generate a secure API key:
```bash
openssl rand -hex 32
```

Fund a devnet wallet for testing:
```bash
solana airdrop 2 <YOUR_REWARD_WALLET_ADDRESS> --url devnet
```

### 3. Configure the Extension

```bash
cd extension
cp .env.example .env
```

Set `BACKEND_API_URL` to your backend URL and `API_KEY` to the same key used in the backend `.env`.

### 4. Build the Extension

```bash
cd extension
npm run build   # production build → extension/dist/
# or
npm run dev     # development watch mode
```

### 5. Start the Backend

```bash
cd backend
npm run dev     # development with nodemon
# or
npm start       # production
```

## Loading the Chrome Extension

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `extension/dist/` directory
5. Note your extension ID — update `CORS_ORIGIN` in `backend/.env` with it:
   ```
   CORS_ORIGIN=chrome-extension://YOUR_EXTENSION_ID_HERE
   ```

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Default |
|---|---|---|
| `PORT` | Server port | `3001` |
| `API_KEY` | Secret key for extension→backend auth | *(required)* |
| `SOLANA_NETWORK` | `devnet`, `testnet`, or `mainnet-beta` | `devnet` |
| `REWARD_WALLET_PRIVATE_KEY` | Base58-encoded private key of the reward wallet | *(required)* |
| `REWARD_AMOUNT_SOL` | SOL amount per reward claim | `0.001` |
| `MAX_REWARDS_PER_USER_PER_DAY` | Daily claim limit per user | `5` |
| `CORS_ORIGIN` | Allowed Chrome extension origin | `*` |

### Extension (`extension/.env`)

| Variable | Description | Default |
|---|---|---|
| `BACKEND_API_URL` | Backend server URL | `http://localhost:3001` |
| `API_KEY` | Must match backend `API_KEY` | *(required)* |
| `SOLANA_NETWORK` | Solana network (informational) | `devnet` |

## API Endpoints

All endpoints require the `x-api-key` header.

### `GET /health`
Health check. Returns `{ status: "ok", timestamp }`.

### `POST /api/data`
Submit accessibility events.

**Body:**
```json
{
  "walletAddress": "SolanaPublicKey...",
  "sessionId": "hex16chars",
  "events": [
    {
      "timestamp": "2024-01-01T00:00:00.000Z",
      "eventType": "focus",
      "ariaRole": "button",
      "text": "Submit form",
      "elementTag": "button",
      "schemaVersion": "1.0"
    }
  ]
}
```

**Response:** `{ success: true, receiptId: "uuid", eventsAccepted: N }`

### `GET /api/data/stats`
Returns today's event statistics.

### `POST /api/rewards/claim`
Claim a SOL reward.

**Body:** `{ "walletAddress": "...", "sessionId": "..." }`

**Response:** `{ success: true, transactionHash: "...", amountSol: 0.001, walletAddress: "..." }`

### `GET /api/rewards/status/:walletAddress`
Get reward status for a wallet.

**Response:** `{ pendingRewards: 0, claimedToday: 2, totalClaimed: 10 }`

## Security Notes

- **API Key**: Stored in the extension build via `dotenv-webpack`. Use a strong random key in production.
- **Private Key**: Never commit `backend/.env` to version control. The reward wallet private key is never logged.
- **Timing-safe comparison**: API key validation uses constant-time comparison to prevent timing attacks.
- **Data Privacy**: Wallet addresses are pseudonymized (djb2 hash) before being stored in event logs. Page URLs are hashed client-side before transmission.
- **Rate Limiting**: Data endpoint: 100 req/15min per IP. Rewards endpoint: 10 req/hr per IP.
- **Session Deduplication**: Each session ID can only claim one reward.

## Project Structure

```
├── extension/
│   ├── manifest.json
│   ├── package.json
│   ├── webpack.config.js
│   ├── .env.example
│   └── src/
│       ├── background/service-worker.js
│       ├── content/screen-reader-collector.js
│       ├── popup/
│       │   ├── index.html
│       │   ├── popup.css
│       │   └── popup.js
│       └── utils/
│           ├── crypto.js
│           ├── storage.js
│           └── wallet.js
└── backend/
    ├── package.json
    ├── .env.example
    └── src/
        ├── server.js
        ├── config/index.js
        ├── middleware/
        │   ├── auth.js
        │   └── rateLimiter.js
        ├── routes/
        │   ├── data.js
        │   └── rewards.js
        └── services/
            ├── dataService.js
            ├── solanaService.js
            └── rewardService.js
```

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m "feat: add my feature"`
4. Push and open a pull request

For production deployments, replace the in-memory Maps in `dataService.js` and `rewardService.js` with a persistent database (PostgreSQL, MongoDB, or Redis).
