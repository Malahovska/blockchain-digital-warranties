require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

const { SEPOLIA_RPC_URL, PRIVATE_KEY, ETHERSCAN_API_KEY } = process.env;
// Only a well-formed key is passed on. A typo in .env would otherwise break every command,
// even "npm test"; scripts/deploy.js explains what is wrong with the key instead.
const key = (PRIVATE_KEY || "").trim();
const accounts = /^(0x)?[0-9a-fA-F]{64}$/.test(key) ? [key] : [];

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      evmVersion: "cancun", // needed by OpenZeppelin 5.x
      optimizer: { enabled: true, runs: 200 }, // smaller contract, lower gas fees
    },
  },
  networks: {
    sepolia: {
      url: SEPOLIA_RPC_URL || "",
      accounts,
    },
  },
  // For "npm run verify:sepolia" (publishes the source code on Etherscan)
  etherscan: { apiKey: ETHERSCAN_API_KEY || "" },
  sourcify: { enabled: false },
  mocha: { timeout: 60000 },
};
