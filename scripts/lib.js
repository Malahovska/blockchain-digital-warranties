// Small helpers shared by the scripts in this folder. OWNER: Person 5.
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const ROOT = path.join(__dirname, "..");
const SEPOLIA_CHAIN_ID = 11155111n;
const FRONTEND_DEPLOYMENT = path.join(ROOT, "frontend", "src", "deployment.json");
const deploymentFile = (name = network.name) => path.join(ROOT, "deployments", `${name}.json`);

/** True for the throw-away blockchain that only lives while one command runs. */
const isInMemory = () => network.name === "hardhat";

/** Stops with a clear message instead of a long stack trace. */
function fail(message) {
  const err = new Error(message);
  err.friendly = true;
  throw err;
}

/** Runs main() and prints friendly errors without a stack trace. */
function runMain(main) {
  main().catch((err) => {
    console.error(err.friendly ? `\n✖ ${err.message}\n` : err);
    process.exitCode = 1;
  });
}

/** Checks .env and the network before anything is sent to Sepolia. */
async function checkNetwork() {
  if (network.name === "sepolia") {
    const { SEPOLIA_RPC_URL, PRIVATE_KEY } = process.env;
    if (!SEPOLIA_RPC_URL) fail("SEPOLIA_RPC_URL is empty. Copy .env.example to .env and fill it in (see DEPLOY.md).");
    if (!PRIVATE_KEY) fail("PRIVATE_KEY is empty. Put the private key of a TEST MetaMask account in .env (see DEPLOY.md).");
    if (!/^(0x)?[0-9a-fA-F]{64}$/.test(PRIVATE_KEY.trim())) {
      fail("PRIVATE_KEY does not look like a private key (64 hex characters). Do NOT use the 12-word recovery phrase.");
    }
  }
  let chainId;
  try {
    ({ chainId } = await ethers.provider.getNetwork());
  } catch (e) {
    fail(`Cannot reach the ${network.name} network. Check SEPOLIA_RPC_URL in .env and your internet connection.`);
  }
  if (network.name === "sepolia" && chainId !== SEPOLIA_CHAIN_ID) {
    fail(`SEPOLIA_RPC_URL points to chain ${chainId}, not Sepolia (${SEPOLIA_CHAIN_ID}). Use a Sepolia RPC URL.`);
  }
  const [signer] = await ethers.getSigners();
  if (!signer) fail("No account to send transactions from. Check PRIVATE_KEY in .env.");
  return { chainId, signer };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Public RPC services spread requests over several servers, and some of them can be a few
 * seconds behind. Right after a transaction, a read may therefore still see the old state.
 * eventually() repeats the read until ok(result) is true (about 1 minute at most).
 */
async function eventually(read, ok, { tries = 20, delayMs = 3000 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      last = await read();
      if (ok(last)) return last;
    } catch (e) {
      last = e;
    }
    if (isInMemory()) break;
    await sleep(delayMs);
  }
  return last;
}

/** Waits until the RPC service sees contract code at the address. */
async function waitForCode(address) {
  const code = await eventually(() => ethers.provider.getCode(address), (c) => typeof c === "string" && c !== "0x");
  return typeof code === "string" && code !== "0x";
}

/**
 * Sends a contract transaction with 30 % extra gas above the estimate.
 * Since the Glamsterdam upgrade (EIP-8037) Sepolia charges storage in a separate "state gas"
 * dimension, and the estimate from some RPC services can come out slightly too low, which
 * makes the transaction run out of gas. Unused gas is not charged.
 *   await withGasBuffer(contract.mintWarranty, buyer, hash, name, endDate)
 */
async function withGasBuffer(method, ...args) {
  const estimate = await method.estimateGas(...args);
  return method(...args, { gasLimit: (estimate * 13n) / 10n });
}

const formatEth = (wei) => `${Number(ethers.formatEther(wei)).toFixed(6)} ETH`;

/** Reads the saved deployment for this network, or stops with a hint. */
function readDeployment() {
  const file = deploymentFile();
  if (isInMemory()) fail("Use --network sepolia or --network localhost: the in-memory network has no saved deployment.");
  if (!fs.existsSync(file)) fail(`No deployment found for ${network.name}. Run the deploy script first (${path.relative(ROOT, file)}).`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** The deployed contract for this network, connected to the first account. */
async function deployedContract() {
  const { address } = readDeployment();
  if (!(await waitForCode(address))) {
    fail(`There is no contract at ${address} on ${network.name}. Was the local node restarted? Deploy again.`);
  }
  return ethers.getContractAt("WarrantyNFT", address);
}

const explorerLink = (kind, value) =>
  network.name === "sepolia" ? `https://sepolia.etherscan.io/${kind}/${value}` : null;

/** Name of a contract custom error inside a failed call, e.g. "AlreadyRegistered", or null. */
function revertName(contract, err) {
  const data = err?.data ?? err?.error?.data ?? err?.info?.error?.data;
  if (err?.revert?.name) return err.revert.name;
  if (typeof data !== "string") return null;
  try {
    return contract.interface.parseError(data)?.name ?? null;
  } catch {
    return null;
  }
}

module.exports = {
  ROOT,
  FRONTEND_DEPLOYMENT,
  deploymentFile,
  isInMemory,
  fail,
  runMain,
  checkNetwork,
  formatEth,
  readDeployment,
  deployedContract,
  explorerLink,
  revertName,
  eventually,
  waitForCode,
  withGasBuffer,
};
