// Deploys the contract and writes its address into the web app.
// Local test:  npx hardhat run scripts/deploy.js
// Sepolia:     npx hardhat run scripts/deploy.js --network sepolia
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

async function main() {
  const Factory = await ethers.getContractFactory("WarrantyNFT");
  const contract = await Factory.deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  console.log(`WarrantyNFT deployed to ${address} on ${network.name}`);

  const out = path.join(__dirname, "..", "frontend", "src", "deployment.json");
  fs.writeFileSync(out, JSON.stringify({ address, network: network.name }, null, 2));
  console.log(`Saved the address to ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
