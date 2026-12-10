# Tests, deployment and measurements (Person 5)

## 1. Tests

```
npm test                                  all 100 tests
npx hardhat test --grep "Transfers"       one group only
npm run coverage                          which contract lines the tests reach
```

The tests are in `test/WarrantyNFT.test.js`, grouped like this:

| Group | What it proves |
|---|---|
| Agreed tests | the 11 tests from the plan (register, issue, block, duplicate serial, valid/expired, transfer, warrantiesOf, gas) |
| Deployment | the deployer is admin; name, symbol, limits; ERC-721 interfaces |
| Shop registry | register, block, register again, rename; only the admin; wrong addresses |
| Issuing – input checks | every rejected input: zero address, own wallet, contract wallet, empty serial/name, 64/65 bytes, Latvian letters, `"` `\` and control characters, past date, exactly 10 years |
| Issuing – stored data | token ids, counters, warrantyDetails, privacy (serial not in the transaction), tokenURI JSON |
| Validity and expiry | valid at exactly the end date, expired 1 second later; blocked shop's warranties stay valid |
| Transfers | resale counter, old owner loses rights, approvals, safeTransferFrom, expired warranties can still be resold |
| Read functions | unknown serial, unknown token, empty and zero-address lists, 25 warranties in one wallet |
| Voiding | 24-hour window to the second, only the issuer, not after resale, serial reusable |
| Emergency pause | issuing stops, checks and transfers keep working |
| Admin hand-over | two-step hand-over, cancelling, renounce disabled |
| Full scenario | the presentation story: sale → repair check → resale → check → expiry |

Coverage: 100 % of branches and 99 % of lines. The only line not reached is an OpenZeppelin hook (`_increaseBalance`) that is only used for batch minting, which this contract does not do.

To show the tests are not empty, each of these deliberate bugs was put into the contract once, and every time at least one test failed: valid one second too short, void after resale allowed, shop issuing to itself allowed, shop counter not counting, backslash allowed in names.

## 2. Deploy to Sepolia

Do this once, at the end, when the contract is final. Every new deployment is a new, empty contract.

**Prepare (10 minutes)**

1. In MetaMask create a **new test account** (Add account). Use it only for this project.
2. Get free Sepolia ETH for it from a faucet, e.g. the Google Cloud Web3 faucet or the Alchemy Sepolia faucet. 0.05 ETH is plenty.
3. Get a free Sepolia RPC URL: make an account on alchemy.com or infura.io, create an app for Ethereum Sepolia and copy the HTTPS URL.
4. Optional, for step 7: a free API key from etherscan.io (My Account → API Keys).
5. Copy `.env.example` to `.env` and fill in:
   - `SEPOLIA_RPC_URL` – the URL from step 3
   - `PRIVATE_KEY` – MetaMask → the test account → ⋮ → Account details → Show private key (64 characters). **Never the 12-word recovery phrase. Never commit `.env`.**
   - `ETHERSCAN_API_KEY` – from step 4
   - `DEMO_SHOPS` – the MetaMask addresses the team will use as shops, e.g. `0xAbc…:Elkor Riga`
   - `DEMO_BUYER_ADDRESS` – optional, a buyer wallet for the sample warranties

**Run**

```
npm test                  6. everything green first
npm run deploy:sepolia    7. deploy (about 30 seconds)
npm run verify:sepolia    8. source code visible on Etherscan
npm run seed:sepolia      9. approve the shop wallets, issue the sample warranties
npm run measure:sepolia   10. real times for the paper (uses about 0.01 ETH)
```

11. In `frontend/src/config.js` set `USE_DUMMY_DATA = false`.
12. Commit and push: `frontend/src/deployment.json`, `deployments/sepolia.json`, `results/`, `frontend/src/config.js`. (`.env` is ignored by git on purpose.)
13. Everyone pulls, opens the app with MetaMask on Sepolia, and does the final check from the README.

The account in `.env` is the **admin**. On the Admin page, use that account to approve more shops later. To give the admin role to another wallet: `transferOwnership(newAddress)`, then the new wallet calls `acceptOwnership()`.

**What the messages mean**

| Message | What to do |
|---|---|
| SEPOLIA_RPC_URL is empty / PRIVATE_KEY is empty | `.env` is missing or not filled in (step 5). The file must be called exactly `.env`. |
| PRIVATE_KEY does not look like a private key | You pasted something else, maybe the recovery phrase. Copy the private key again. |
| Cannot reach the sepolia network | Wrong RPC URL or no internet. |
| points to chain …, not Sepolia | The RPC URL is for another network (e.g. mainnet). Make a Sepolia app. |
| Not enough ETH | Faucet again for the address that is printed. |
| A contract is already deployed on sepolia | Protection against replacing the demo contract. Only if you really want a new one, follow the command in the message. |
| The account in .env is not the admin | `seed` must be run with the same account that deployed. |
| Verification failed | Wait a minute after deploying and run `npm run verify:sepolia` again. |

## 3. Measurements for the paper (section 5)

```
npm run measure            fast, on the test network: gas numbers
npm run measure:sepolia    on Sepolia: also real confirmation times
```

Both write a ready table to `results/measurements-<network>.md`. Before copying the euro values into the paper, put the day's ETH price and gas prices in `.env` (`ETH_PRICE_EUR`, `GAS_PRICES_GWEI`; Etherscan's gas tracker shows the gas price) and run it again.

Gas does not depend on the network, so the numbers below are the same on Sepolia:

| Step | Gas | Who pays |
|---|---:|---|
| Deploy contract | 3,079,300 | project, once |
| Register shop (with name) | ≈ 103,000–120,000 | admin, once per shop |
| Issue warranty | ≈ 275,000 | shop, per sale |
| Resale transfer | ≈ 87,000 | seller |
| Void a mistaken warranty | ≈ 73,000 | shop |
| Block shop | ≈ 30,000 | admin |
| Check warranty | 0 (read call) | – |

Points for the discussion: checking is free and takes milliseconds, so it suits repair services. Issuing costs the shop about as much gas as 13 ordinary ETH payments (21,000 gas each), mostly for storing the warranty; on mainnet the fee depends on the gas price of the day, which is an argument for a cheaper layer-2 network in a real launch.
