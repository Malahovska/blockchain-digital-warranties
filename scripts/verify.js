// Publishes the contract's source code on Etherscan, so anyone (and the lecturer) can read
// the code of the deployed contract. OWNER: Person 5.
//
//   npm run verify:sepolia
//
// Needs ETHERSCAN_API_KEY in .env (free account on etherscan.io → API Keys).
const { network, run } = require("hardhat");
const { readDeployment, fail, runMain, explorerLink } = require("./lib");

async function main() {
  if (network.name !== "sepolia") fail("Verification only makes sense on Sepolia: npm run verify:sepolia");
  if (!process.env.ETHERSCAN_API_KEY) {
    fail("ETHERSCAN_API_KEY is empty. Create a free API key on etherscan.io and put it in .env.");
  }
  const { address } = readDeployment();
  console.log(`Verifying ${address} on Etherscan ...`);
  try {
    await run("verify:verify", { address, constructorArguments: [] });
  } catch (err) {
    if (/already verified/i.test(err.message)) {
      console.log("The contract was already verified.");
    } else {
      fail(`Verification failed: ${err.message}\n  Wait a minute after deploying and try again.`);
    }
  }
  console.log(`✔ Source code: ${explorerLink("address", address)}#code`);
}

runMain(main);
