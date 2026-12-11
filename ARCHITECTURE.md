# Architecture and design decisions

## Overview

```mermaid
flowchart LR
    subgraph Browser["User's browser"]
        UI["React web app<br/>Shop · My warranties · Repair · Admin"]
        API["api.js<br/>one layer for all blockchain calls"]
        MM["MetaMask<br/>wallet, signs transactions"]
    end
    subgraph Sepolia["Ethereum Sepolia"]
        C["WarrantyNFT.sol<br/>ERC-721 smart contract"]
    end
    UI --> API --> MM -->|"JSON-RPC: reads (free)<br/>and signed transactions"| C
    C -->|"events, return values,<br/>custom errors"| API
```

There is no backend server and no database. The smart contract is the only shared state; the web app is a static site that any shop, buyer or repair service can open. Every actor uses their own wallet, so nobody has to trust a central operator to keep the warranty records.

| Layer | Technology | Responsibility |
|---|---|---|
| Smart contract | Solidity 0.8.24, OpenZeppelin 5 | shop registry, warranty tokens, all business rules |
| Blockchain access | ethers v6, MetaMask | signing, reading, turning contract errors into readable messages |
| Web app | React 18, Vite | four role pages, input validation before sending |
| Tooling | Hardhat | compile, 100 tests, deployment and measurement scripts |

## Data stored on-chain

Per warranty (one ERC-721 token):

| Field | Type | Why |
|---|---|---|
| `serialHash` | bytes32 | keccak256 of the serial number: links the token to the product without publishing the serial |
| `issuer` | address | the shop that sold the product |
| `productName` | string, max 64 bytes | readable in the wallet and for the repair service |
| `endDate` | uint64 (Unix seconds) | warranty is valid until and including this second |
| `issuedAt` | uint64 | needed for the 24-hour void window |
| `transferCount` | uint32 | number of resales; also blocks voiding after a resale |

Per shop: `approved`, `name`, `registeredAt`, `warrantiesIssued`. A lookup table `serialHash → tokenId` makes the repair check a single read and enforces one warranty per serial number.

No personal data (names, e-mails, receipts) is stored. Wallet addresses are pseudonymous.

## Main flows

```mermaid
sequenceDiagram
    actor Admin
    actor Shop
    actor Buyer
    actor Repair as Repair service
    participant C as WarrantyNFT
    Admin->>C: registerShopWithName(shop, "Elkor Riga")
    Shop->>C: mintWarranty(buyer, keccak256(serial), "Laptop X15", endDate)
    C-->>Buyer: ERC-721 token #1 (Transfer + WarrantyIssued events)
    Buyer->>C: transferFrom(buyer, newOwner, 1)   (on resale)
    Repair->>C: checkWarranty(keccak256(serial))   (free read)
    C-->>Repair: issuer, current owner, endDate, valid
```

The serial number is hashed in the browser (`api.js`, after trimming spaces), so the plain serial never leaves the user's computer. The repair service hashes the serial printed on the product in the same way and looks it up.

## Design decisions

| Decision | Alternative considered | Why we chose it |
|---|---|---|
| ERC-721 token per warranty | a simple mapping of records | works in any wallet out of the box, transfer and ownership rules come from a tested standard, warranties move with the product on resale |
| ERC-721 Enumerable | event indexing (The Graph) | the "My warranties" list is one call, no extra service to run |
| Hash of the serial on-chain | plain serial | GDPR / privacy: the serial cannot be read from the blockchain, but anyone holding the product can still verify it |
| Approved-shop registry with an admin | anyone can issue | prevents fake warranties; in a real launch the admin would be the platform operator or a consortium multisig |
| Blocking a shop does not cancel its warranties | burn on block | buyers who bought in good faith keep their warranty |
| Shop can void within 24 h, only before resale | no undo / undo any time | fixes typos at the till without letting a shop take back a warranty later |
| Ownable2Step, renounce disabled | Ownable | a typo in the new admin address cannot lock the registry forever |
| Pausable (issuing only) | no emergency stop | stops new warranties if a shop key leaks, while checks and transfers keep working |
| Custom errors | revert strings | cheaper, and the web app can show a precise message for each case |
| On-chain JSON metadata (`tokenURI`) | IPFS | no external hosting that could disappear; names are validated so the JSON is always valid |
| Static web app, no backend | server with a database | nothing to host or secure; the contract is the single source of truth |

## Safeguards

- Access control: only the admin manages shops, only approved shops issue, only the owner (or someone they approved) transfers.
- Input checks in the contract (not only in the UI): zero addresses, issuing to oneself, contract wallets that cannot hold tokens (`_safeMint`), empty or duplicate serials, names over 64 bytes or with characters that would break JSON, end dates in the past or more than 10 years ahead.
- A failed transaction changes nothing (the whole call reverts).
- The web app distinguishes "no warranty" (the contract's `NoWarrantyForSerial` answer) from network problems, so a lost connection is never shown as "no warranty".

## Testing

`test/WarrantyNFT.test.js`: 100 tests, 100 % branch coverage. Includes exact time edges (valid at the end date, expired one second later; void at exactly 24 h), multi-byte Latvian letters in names, approvals, pause, admin hand-over and the full sale → resale → repair → expiry story. Deliberately planted bugs were each caught by at least one test.

## Costs

| Step | Gas, local test network | Gas, Sepolia after the Glamsterdam upgrade |
|---|---:|---:|
| Deploy contract | 3.08 M | 21.57 M |
| Register shop | ≈ 0.10–0.12 M | ≈ 0.37–0.47 M |
| Issue warranty | ≈ 0.28 M | ≈ 1.16–1.19 M |
| Repair check | free (read) | free (read) |

Sepolia activated EIP-8037 (higher gas for creating new state) shortly before our deployment, so storage-heavy steps cost 4–7 times more gas than on the older rules our local network uses. Full results: `results/`.

## Known limitations and future work

- The admin is one wallet. In production: a multisig or a consortium of shops and manufacturers.
- Reads go through MetaMask, so even the repair page needs the extension. A public read-only RPC would let anyone check without a wallet.
- A lost wallet means lost warranties. Possible fixes: shop-assisted recovery, or smart-contract wallets with social recovery.
- Fees: on mainnet a shop pays for every warranty. A layer-2 network (e.g. Arbitrum, Base) would cut this to cents.
- Repair history is not stored yet; recording authorised repairs would fit the EU Right to Repair rules and the Digital Product Passport.
- The serial hash can be guessed for short, predictable serial numbers. A salted hash or the manufacturer signing the serial would make that harder.
