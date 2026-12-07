# Blockchain-Based Digital Warranties – Group 5

A shop issues a digital warranty (an ERC-721 token) at the moment of sale. The buyer keeps all warranties in one wallet and can transfer a warranty to a new owner when reselling the product. A repair service checks the warranty by serial number. Only the hash of the serial number is stored on the blockchain.

## Project structure

```
contracts/WarrantyNFT.sol      smart contract                        Person 4
test/WarrantyNFT.test.js       tests                                 Person 5
scripts/deploy.js              deployment (writes address to app)    Person 5
frontend/src/App.jsx           app shell, wallet connect, navigation Person 1
frontend/src/api.js            all blockchain calls in one place     Person 1
frontend/src/pages/ShopPage.jsx     issue warranty                   Person 1
frontend/src/pages/BuyerPage.jsx    my warranties + transfer         Person 2
frontend/src/pages/RepairPage.jsx   check by serial number           Person 3
frontend/src/pages/AdminPage.jsx    register / block shops           Person 3
```

Everyone works only in their own files, so nobody overwrites anyone else.

## Setup (everyone, once)

1. Install Node.js 20 or newer and MetaMask (browser extension).
2. In MetaMask, switch to the Sepolia test network and get free test ETH from a Sepolia faucet.
3. In the project folder:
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

The app starts in **dummy data mode** (`USE_DUMMY_DATA = true` in `frontend/src/config.js`). Every page works with fake data, without MetaMask or a deployed contract. Test serial numbers for the repair page: SN-1001 (valid), SN-1002 (expired), SN-9999 (no warranty).

## The agreed contract functions (do not rename)

| Function | Who | Used by |
|---|---|---|
| `registerShop(shop)`, `removeShop(shop)` | admin only | Admin page |
| `isShop(address)` | anyone (read) | Admin page |
| `mintWarranty(buyer, serialHash, productName, endDate)` | approved shop only | Shop page |
| `transferFrom(from, to, tokenId)` | current owner only | Buyer page |
| `checkWarranty(serialHash)` → issuer, owner, endDate, valid | anyone (read, free) | Repair page |
| `warrantiesOf(owner)` → tokenIds | anyone (read, free) | Buyer page |
| `getWarranty(tokenId)` → serialHash, productName, endDate, issuer, valid | anyone (read, free) | Buyer page |

`serialHash` = keccak256 of the serial number, made in the browser by `hashSerial()` in `api.js`. `endDate` = Unix time in seconds.

Pages never call the contract directly. They call the functions in `frontend/src/api.js`, which use either dummy data or the real contract depending on `USE_DUMMY_DATA`.

## Tasks

**Person 1 – App base and Shop page:** create the GitHub repo and add everyone. Own `App.jsx`, `api.js`, `config.js` and `styles.css`. Build the shop form (serial number, product name, buyer wallet, warranty period in months). Show success or error messages. Paper: section 1, Introduction and problem.

**Person 2 – Buyer page:** table of my warranties (product, shop, end date, valid/expired) and a transfer form per warranty. Paper: section 2, Motivation.

**Person 3 – Repair and Admin pages:** check by serial number with a clear VALID / EXPIRED / NO WARRANTY result; register, block and check shops. Paper: section 3, Alternatives.

**Person 4 – Smart contract:** replace every `TODO Person 4` in `contracts/WarrantyNFT.sol`. Paper: section 4, Method and solution.

**Person 5 – Tests, deployment, measurements:** write the pending tests in `test/WarrantyNFT.test.js`, deploy to Sepolia, measure gas per mint and transfer, and the check time. Paper: section 5, Results and adoption.

## Contract commands (Persons 4 and 5)

```
npm run compile        compile the contract
npm test               run the tests
npm run deploy:local   test deployment on a local blockchain
```

Until Person 4 finishes the contract, the example test fails with "TODO Person 4" and the others show as pending. That is expected.

## Deploy to Sepolia (Person 5, at the end)

1. Copy `.env.example` to `.env`. Fill in a Sepolia RPC URL (free from Alchemy or Infura) and the private key of a **test-only** MetaMask account with Sepolia ETH. Never commit `.env`.
2. Run `npm run deploy:sepolia`. The address is saved to `frontend/src/deployment.json` automatically. Commit that file.
3. The wallet that deployed the contract is the admin. Use it on the Admin page to register the shop wallets.
4. Set `USE_DUMMY_DATA = false` in `frontend/src/config.js`. Now all pages use the real contract.

## Final check (everyone together)

Admin registers a shop → shop issues a warranty → buyer sees it → buyer transfers it → repair service checks it and sees the new owner.
