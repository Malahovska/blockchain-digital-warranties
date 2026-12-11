# Blockchain-Based Digital Warranties

Group 5 project for the course *Blockchain for Business* (DatZM029), University of Latvia, 2026.

A shop issues a digital warranty as an ERC-721 token at the moment of sale. The buyer keeps all warranties in one wallet and can transfer a warranty to the new owner when reselling the product. A repair service checks a warranty by serial number, for free and in seconds. Only the hash of the serial number is stored on the blockchain, never personal data.

How the parts fit together and why it is built this way: see [ARCHITECTURE.md](ARCHITECTURE.md).

## How it works

| Role | What they do | Page |
|---|---|---|
| Admin | approves shops that may issue warranties, can block them | Admin |
| Shop | issues a warranty to the buyer's wallet at the moment of sale | Shop |
| Buyer | sees their warranties and transfers one when reselling the product | My warranties |
| Repair service | checks by serial number: valid, expired or no warranty, and who owns it | Repair service |

Rules the contract enforces:

- Only approved shops can issue warranties, and one serial number can have only one warranty.
- Blocking a shop stops new warranties only. Warranties it already issued stay valid.
- A warranty is valid until and including its end date, at most 10 years ahead.
- Only the current owner can transfer a warranty. The end date and issuing shop never change.
- A shop can cancel a warranty issued by mistake within 24 hours, if it has not been transferred yet.
- The admin can pause new issuing in an emergency. Checks and transfers keep working.

## Technology

- Smart contract: Solidity 0.8.24, OpenZeppelin 5 (ERC-721, Enumerable, Ownable2Step, Pausable)
- Development and tests: Hardhat, ethers v6, Mocha/Chai
- Web app: React 18 + Vite, MetaMask
- Network: Ethereum Sepolia test network

## Project structure

```
contracts/WarrantyNFT.sol        smart contract
test/WarrantyNFT.test.js         100 automated tests
scripts/deploy.js                deployment (writes the address to the web app)
scripts/verify.js                publishes the source code on Etherscan
scripts/seed.js                  approves demo shops, issues sample warranties
scripts/measure.js               gas, fee and time measurements
deployments/                     record of the Sepolia deployment
results/                         measurement results
frontend/src/App.jsx             app layout, wallet connection, navigation
frontend/src/api.js              all blockchain calls in one place
frontend/src/config.js           settings (demo mode, contract address)
frontend/src/pages/              Shop, My warranties, Repair service and Admin pages
```

## Setup

1. Install Node.js 20 or newer and the MetaMask browser extension.
2. In the project folder:
   ```
   npm install
   cd frontend
   npm install
   ```

## Run the web app

```
cd frontend
npm run dev
```

Open the link it prints (usually http://localhost:5173).

With `USE_DUMMY_DATA = true` in `frontend/src/config.js`, every page works with demo data, without MetaMask or a deployed contract. Test serial numbers for the repair page: SN-1001 (valid), SN-1002 (expired), SN-9999 (no warranty).

With `USE_DUMMY_DATA = false`, the app uses the contract on Sepolia. Switch MetaMask to the Sepolia network and get free test ETH from a Sepolia faucet.

## Main contract functions

| Function | Who | Used by |
|---|---|---|
| `registerShop(shop)`, `removeShop(shop)` | admin only | Admin page |
| `isShop(address)` | anyone (read) | Admin page |
| `mintWarranty(buyer, serialHash, productName, endDate)` | approved shop only | Shop page |
| `transferFrom(from, to, tokenId)` | current owner only | My warranties |
| `checkWarranty(serialHash)` → issuer, owner, endDate, valid | anyone (read, free) | Repair page |
| `warrantiesOf(owner)` → tokenIds | anyone (read, free) | My warranties |
| `getWarranty(tokenId)` → serialHash, productName, endDate, issuer, valid | anyone (read, free) | My warranties |

`serialHash` is the keccak256 hash of the serial number, made in the browser. `endDate` is Unix time in seconds.

## Commands

```
npm run compile          compile the contract
npm test                 run the tests
npm run coverage         test coverage report (coverage/index.html)
npm run deploy:local     test deployment on a throw-away blockchain
npm run measure          gas and check time (results/measurements-hardhat.md)
```

## Deploy to Sepolia

Step by step, with the error messages explained: see `DEPLOY.md`. In short:

```
npm run deploy:sepolia   deploy; saves the address to frontend/src/deployment.json
npm run verify:sepolia   publish the source code on Etherscan
npm run seed:sepolia     approve the demo shop wallets (DEMO_SHOPS in .env)
npm run measure:sepolia  real confirmation times
```

Then set `USE_DUMMY_DATA = false` in `frontend/src/config.js`. The wallet that deployed the contract is the admin.

## Demo scenario

Admin approves a shop → shop issues a warranty → buyer sees it → buyer transfers it → repair service checks it and sees the new owner.

## Privacy

Only the hash of the serial number, the product name, the end date and wallet addresses are stored on the blockchain. Names, receipts and other personal data are never stored, in line with GDPR.
