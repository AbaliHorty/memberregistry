# Membership Registry DApp

A full-stack token-gated membership system built with Ethereum smart contracts, React frontend, and Express backend.

## Features

### Smart Contract
- **ERC721 Membership NFTs**: Each member receives a unique NFT representing their membership
- **Tiered Membership System**: Standard, Premium, and VIP tiers with different benefits
- **Role-Based Access Control**: Admin, Moderator, Premium, and Standard roles
- **Time-Limited Memberships**: 1-year duration with renewal capability
- **Upgrade Path**: Members can upgrade to higher tiers
- **Pausable**: Emergency pause functionality
- **Reentrancy Protection**: Secure against reentrancy attacks

### Backend
- **SQLite Database**: Member profiles, activity logs, and access tracking
- **Token Verification**: On-chain membership verification
- **Protected API Endpoints**: Tier-based content access
- **Webhook Support**: Contract event synchronization

### Frontend
- **MetaMask Integration**: Easy wallet connection
- **Membership Dashboard**: View and manage membership status
- **Tier Selection**: Join with different membership levels
- **Token-Gated Content**: Access content based on membership tier
- **Real-time Stats**: View registry statistics

## Quick Start

### Prerequisites
- Node.js 18+
- MetaMask browser extension

### Installation

1. Navigate to the project:
```bash
cd contracts
```

2. Install dependencies:
```bash
npm install
```

3. Create environment file:
```bash
cp .env.example .env
```

4. Start local blockchain, deploy, and run all services:
```bash
npm run start:all
```

Or run services separately:
```bash
# Terminal 1: Start local blockchain
npm run node

# Terminal 2: Deploy contract
npm run deploy:local

# Terminal 3: Start backend
npm run backend

# Terminal 4: Start frontend
npm run dev
```

5. Open http://localhost:5173 in your browser

## Usage

### Joining the Registry
1. Connect your MetaMask wallet
2. Select a membership tier (Standard, Premium, or VIP)
3. Pay the membership fee
4. Receive your membership NFT

### Accessing Content
- **Standard**: Basic forums, newsletter, community chat
- **Premium**: + Analytics, early access, priority support
- **VIP**: + Consultations, governance voting, exclusive events

### Managing Membership
- View membership details and expiration
- Upgrade to higher tiers
- Renew before expiration

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Frontend  │────▶│   Backend   │────▶│  Blockchain │
│  (React)    │◀────│  (Express)  │◀────│  (Hardhat)  │
└─────────────┘     └─────────────┘     └─────────────┘
                           │
                           ▼
                    ┌─────────────┐
                    │   SQLite    │
                    │   Database  │
                    └─────────────┘
```

## Contract Functions

### User Functions
- `joinRegistry(uint8 tier)` - Join with selected tier
- `upgradeMembership(uint8 newTier)` - Upgrade to higher tier
- `renewMembership()` - Renew membership for another year
- `hasActiveMembership(address)` - Check if address has active membership

### Admin Functions
- `revokeMembership(address)` - Remove a member
- `setTierPrice(uint8 tier, uint256 price)` - Update tier pricing
- `pause()` / `unpause()` - Emergency controls
- `withdrawFunds()` - Withdraw contract balance

## API Endpoints

### Membership
- `GET /api/membership/status?address=0x...` - Check membership status
- `GET /api/members/:address` - Get member details

### Content Access
- `GET /api/content/basic?address=0x...` - Standard content
- `GET /api/content/premium?address=0x...` - Premium content
- `GET /api/content/vip?address=0x...` - VIP content

### Stats
- `GET /api/stats` - Registry statistics
- `GET /api/members` - All members

## Deployment

### Local Development
```bash
npm run node
npm run deploy:local
```

### Sepolia Testnet
1. Set `PRIVATE_KEY` and `SEPOLIA_RPC_URL` in `.env`
2. Run:
```bash
npm run deploy:sepolia
```

### Mainnet
1. Set `PRIVATE_KEY` and `MAINNET_RPC_URL` in `.env`
2. Run:
```bash
hardhat run scripts/deploy.js --network mainnet
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `PRIVATE_KEY` | Deployer wallet private key |
| `SEPOLIA_RPC_URL` | Sepolia network RPC URL |
| `MAINNET_RPC_URL` | Mainnet RPC URL |
| `ETHERSCAN_API_KEY` | For contract verification |
| `VITE_CONTRACT_ADDRESS` | Deployed contract address |
| `VITE_BACKEND_URL` | Backend API URL |
| `BACKEND_PRIVATE_KEY` | Backend wallet for transactions |

## Testing

Run Hardhat tests:
```bash
npm test
```

## License

MIT
