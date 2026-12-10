// Shared settings. OWNER: Person 1.
import deployment from "./deployment.json";

// true  = pages use fake data from dummyData.js (works without MetaMask or a contract)
// false = pages talk to the real contract on Sepolia
export const USE_DUMMY_DATA = false;

// Filled in automatically by "npm run deploy:sepolia" (scripts/deploy.js)
export const CONTRACT_ADDRESS = deployment.address;

export const SEPOLIA_CHAIN_ID = "0xaa36a7"; // 11155111
export const EXPLORER_URL = "https://sepolia.etherscan.io"; // for links to transactions

// Limits the contract checks (contracts/WarrantyNFT.sol). The shop form checks them first,
// so a mistake is shown right away instead of after a MetaMask prompt.
export const MAX_NAME_BYTES = 64; // MAX_NAME_LENGTH
// MAX_WARRANTY_DURATION is 10 × 365 days. 120 months is always a few days longer
// (leap days), so the longest period the contract accepts is 119 months.
export const MAX_WARRANTY_MONTHS = 119;
