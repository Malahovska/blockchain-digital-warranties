// Shared settings. OWNER: Person 1.
import deployment from "./deployment.json";

// true  = pages use fake data from dummyData.js (works without MetaMask or a contract)
// false = pages talk to the real contract on Sepolia
export const USE_DUMMY_DATA = true;

// Filled in automatically by "npm run deploy:sepolia" (scripts/deploy.js)
export const CONTRACT_ADDRESS = deployment.address;

export const SEPOLIA_CHAIN_ID = "0xaa36a7"; // 11155111
