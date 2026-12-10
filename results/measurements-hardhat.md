# Measurements – hardhat

Measured 2026-12-10 21:32 UTC on hardhat (chain 31337), Solidity 0.8.24 with optimizer (200 runs).

## Transactions

| Step | Gas used | Time (s) | Mainnet € at 0.5 gwei | Mainnet € at 2 gwei | Mainnet € at 10 gwei |
|---|---:|---:|---:|---:|---:|
| Deploy contract | 3,079,300 | 0.01 | 4.62 | 18.48 | 92.38 |
| Register shop | 120,286 | 0 | 0.18 | 0.72 | 3.61 |
| Issue warranty (mint) | 275,335 | 0 | 0.41 | 1.65 | 8.26 |
| Resale (transfer) | 86,795 | 0 | 0.13 | 0.52 | 2.60 |
| Issue 2nd warranty | 276,502 | 0 | 0.41 | 1.66 | 8.30 |
| Void mistaken warranty | 72,756 | 0 | 0.11 | 0.44 | 2.18 |
| Block shop | 30,361 | 0 | 0.0455 | 0.18 | 0.91 |

Euro values assume 1 ETH = 3000 EUR (set ETH_PRICE_EUR and GAS_PRICES_GWEI in .env to the day's values). Times are from the in-memory test network (no real blocks), so they are not realistic; run `npm run measure:sepolia` for real confirmation times.

## Free checks (no transaction, no fee)

| Function | Median (ms) | Min (ms) | Max (ms) | Runs |
|---|---:|---:|---:|---:|
| checkWarranty | 0.6 | 0.4 | 2.5 | 20 |
| warrantyDetailsBySerial | 0.7 | 0.5 | 3.3 | 20 |
| warrantiesOf | 0.4 | 0.3 | 1.1 | 20 |

A check would cost 28,991 gas if it were sent as a transaction, but read calls are free.

## Who pays what in one warranty's life

- Shop: issuing ≈ 275,335 gas per sale.
- Buyer: a resale transfer ≈ 86,795 gas.
- Repair service: checking is free.
- Admin: registering a shop ≈ 120,286 gas, once per shop.
