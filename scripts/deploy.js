// Deploys WarrantyNFT. OWNER: Person 5.
//
//   npm run deploy:local     test run on a throw-away blockchain (nothing is saved)
//   npm run deploy:sepolia   real deployment on Sepolia (needs .env, see DEPLOY.md)
//
// On Sepolia the script:
//   1. checks .env, the network and that the account has enough test ETH,
//   2. refuses to deploy a second contract by accident (all warranties live in the first one),
//   3. deploys, waits for 2 confirmations and checks the contract really works,
//   4. saves the address to frontend/src/deployment.json (the web app reads it)
//      and the full record to deployments/sepolia.json (for the paper: tx, block, gas, fee).
// Commit both files after a Sepolia deployment.
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");
const {
  ROOT,
  FRONTEND_DEPLOYMENT,
  deploymentFile,
  isInMemory,
  fail,
  runMain,
  checkNetwork,
  formatEth,
  explorerLink,
  eventually,
  waitForCode,
} = require("./lib");

const CONFIRMATIONS = network.name === "sepolia" ? 2 : 1;

async function main() {
  const { chainId, signer } = await checkNetwork();
  const deployer = await signer.getAddress();
  const balance = await ethers.provider.getBalance(deployer);
  console.log(`Network:  ${network.name} (chain ${chainId})`);
  console.log(`Deployer: ${deployer}  (becomes the registry admin)`);
  console.log(`Balance:  ${formatEth(balance)}`);

  // --- Do not replace an existing deployment by accident --------------------------------
  const recordFile = deploymentFile();
  if (!isInMemory() && fs.existsSync(recordFile) && process.env.FORCE_REDEPLOY !== "true") {
    const old = JSON.parse(fs.readFileSync(recordFile, "utf8"));
    if ((await ethers.provider.getCode(old.address)) !== "0x") {
      const cmd = network.name === "sepolia" ? "npm run deploy:sepolia" : `npx hardhat run scripts/deploy.js --network ${network.name}`;
      fail(
        `A contract is already deployed on ${network.name} at ${old.address}.\n` +
          `  Deploying again creates a NEW, empty contract: shops and warranties in the old one\n` +
          `  will not be visible in the app any more. If you really want that, run:\n` +
          `    PowerShell:  $env:FORCE_REDEPLOY="true"; ${cmd}; Remove-Item Env:FORCE_REDEPLOY\n` +
          `    Git Bash:    FORCE_REDEPLOY=true ${cmd}`
      );
    }
  }

  // --- Enough ETH for the deployment fee? -----------------------------------------------
  const Factory = await ethers.getContractFactory("WarrantyNFT");
  const deployTx = await Factory.getDeployTransaction();
  const gasEstimate = await ethers.provider.estimateGas({ ...deployTx, from: deployer });
  const feeData = await ethers.provider.getFeeData();
  const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;
  const maxFee = gasEstimate * gasPrice;
  console.log(`Estimated gas: ${gasEstimate}  (max fee ≈ ${formatEth(maxFee)})`);
  if (balance < maxFee) {
    fail(
      `Not enough ETH: the account has ${formatEth(balance)} but the deployment may cost up to ${formatEth(maxFee)}.\n` +
        `  Get free Sepolia ETH from a faucet (see DEPLOY.md) for ${deployer}.`
    );
  }

  // --- Deploy -------------------------------------------------------------------------------
  console.log("\nDeploying WarrantyNFT ...");
  const started = Date.now();
  const contract = await Factory.deploy();
  const tx = contract.deploymentTransaction();
  console.log(`Transaction sent: ${tx.hash}`);
  if (explorerLink("tx", tx.hash)) console.log(`Follow it: ${explorerLink("tx", tx.hash)}`);
  const receipt = await tx.wait(CONFIRMATIONS);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const address = await contract.getAddress();

  if (receipt.status !== 1) fail(`The deployment transaction failed. See ${explorerLink("tx", tx.hash) || tx.hash}`);

  // --- Check it really works before saving the address -------------------------------------
  // (A public RPC service can need a few seconds before every server sees the new contract.)
  if (!(await waitForCode(address))) {
    fail(
      `The RPC service still does not see the contract at ${address}.\n` +
        `  The deployment itself succeeded (${explorerLink("tx", tx.hash) || tx.hash}).\n` +
        `  Wait a minute and run the deploy again, or use an Alchemy RPC URL (see DEPLOY.md).`
    );
  }
  const owner = await eventually(() => contract.owner(), (o) => o === deployer);
  if (owner !== deployer) fail("Check failed: the deployer is not the admin of the new contract.");
  const symbol = await eventually(() => contract.symbol(), (s) => s === "WRNTY");
  if (symbol !== "WRNTY") fail("Check failed: the contract at the new address is not WarrantyNFT.");

  const fee = receipt.gasUsed * (receipt.gasPrice ?? receipt.effectiveGasPrice ?? 0n);
  console.log(`\n✔ WarrantyNFT deployed to ${address}`);
  console.log(`  block ${receipt.blockNumber}, gas used ${receipt.gasUsed}, fee ${formatEth(fee)}, ${seconds} s`);

  if (isInMemory()) {
    console.log("\nThis was a test run on the in-memory network: it is gone when this command ends,");
    console.log("so deployment.json was NOT changed. Use npm run deploy:sepolia for the real deployment.");
    return;
  }

  // --- Save ------------------------------------------------------------------------------
  const record = {
    address,
    network: network.name,
    chainId: Number(chainId),
    admin: deployer,
    transactionHash: tx.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(),
    feeEth: ethers.formatEther(fee),
    deployedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(recordFile), { recursive: true });
  fs.writeFileSync(recordFile, JSON.stringify(record, null, 2) + "\n");
  console.log(`Saved the record to ${path.relative(ROOT, recordFile)}`);

  // The web app only works with Sepolia (it asks MetaMask to switch to Sepolia),
  // so only a Sepolia deployment changes the address the app uses.
  if (network.name === "sepolia") {
    fs.writeFileSync(FRONTEND_DEPLOYMENT, JSON.stringify({ address, network: network.name }, null, 2) + "\n");
    console.log(`Saved the address to ${path.relative(ROOT, FRONTEND_DEPLOYMENT)}`);
    console.log(`\nContract on Etherscan: ${explorerLink("address", address)}`);
    console.log("Next steps:");
    console.log("  1. npm run verify:sepolia     (shows the source code on Etherscan, needs ETHERSCAN_API_KEY)");
    console.log("  2. npm run seed:sepolia       (registers the demo shop wallets from .env)");
    console.log("  3. set USE_DUMMY_DATA = false in frontend/src/config.js");
    console.log("  4. commit frontend/src/deployment.json, deployments/sepolia.json and config.js");
  } else {
    console.log(`(${network.name} deployment: frontend/src/deployment.json was not changed)`);
  }
}

runMain(main);
