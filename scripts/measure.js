// Measurements for the paper (section 5, Results): gas, fees and time. OWNER: Person 5.
//
//   npm run measure            on the in-memory network (fast, gas numbers are the same as on Sepolia)
//   npm run measure:sepolia    on Sepolia (also gives real confirmation times; costs a little test ETH)
//
// The script deploys its OWN fresh contract, so the demo contract is never touched, then runs
// the whole warranty life cycle once and measures every step:
//   deploy → register shop → issue → resale transfer → issue + void → block shop
// and how long a free check (checkWarranty, warrantiesOf) takes, repeated CHECK_RUNS times.
//
// Fees in euro are a projection for Ethereum mainnet. Set the day's numbers in .env before
// copying them into the paper (Etherscan gas tracker and any ETH price site):
//   ETH_PRICE_EUR=...           price of 1 ETH in euro
//   GAS_PRICES_GWEI=0.5,2,10    gas prices to compare (low, typical, busy)
//
// Results are written to results/measurements-<network>.md (a table to paste) and .json.
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");
const { ROOT, checkNetwork, fail, runMain, formatEth, isInMemory, eventually, waitForCode, withGasBuffer } = require("./lib");

const CHECK_RUNS = Number(process.env.CHECK_RUNS || 20);
const ETH_PRICE_EUR = Number(process.env.ETH_PRICE_EUR || 3000);
const GAS_PRICES_GWEI = (process.env.GAS_PRICES_GWEI || "0.5,2,10").split(",").map(Number);
const YEAR = 365 * 24 * 3600;

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

/** The wallets for the life cycle. On Sepolia there is only one key, so helpers are made. */
async function getActors(admin) {
  if (network.name !== "sepolia") {
    const [, shop, buyer, newOwner] = await ethers.getSigners();
    return { shop, buyer, newOwner: newOwner.address, funded: null };
  }
  // On Sepolia the admin wallet also acts as the shop. The buyer is a new throw-away wallet
  // that gets just enough test ETH for one transfer; the new owner only needs an address.
  const buyer = ethers.Wallet.createRandom().connect(ethers.provider);
  const newOwner = ethers.Wallet.createRandom().address;
  const fee = await ethers.provider.getFeeData();
  const funding = 1_500_000n * (fee.maxFeePerGas ?? fee.gasPrice) * 2n; // transfers cost more gas since Glamsterdam
  await (await admin.sendTransaction({ to: buyer.address, value: funding })).wait();
  return { shop: admin, buyer, newOwner, funded: funding };
}

async function main() {
  const { chainId, signer: admin } = await checkNetwork();
  if (network.name === "sepolia") {
    const balance = await ethers.provider.getBalance(admin.address);
    console.log(`Balance: ${formatEth(balance)}`);
    if (balance < ethers.parseEther("0.01")) fail("Keep at least 0.01 Sepolia ETH for the measurements (faucet: see DEPLOY.md).");
  }
  console.log(`Measuring on ${network.name} (chain ${chainId}) ...\n`);

  const steps = [];
  /** Sends one transaction, waits for 1 confirmation and records gas, fee and time. */
  async function measure(label, sendTx) {
    const started = performance.now();
    const tx = await sendTx();
    const receipt = await tx.wait();
    const seconds = (performance.now() - started) / 1000;
    const gasPrice = receipt.gasPrice ?? receipt.effectiveGasPrice ?? 0n;
    const step = { step: label, gasUsed: Number(receipt.gasUsed), feeWei: (receipt.gasUsed * gasPrice).toString(), seconds: round(seconds, 2), tx: receipt.hash };
    steps.push(step);
    console.log(`  ${label.padEnd(26)} gas ${String(step.gasUsed).padStart(9)}   ${step.seconds} s`);
    return receipt;
  }

  // --- The life cycle --------------------------------------------------------------------------
  const Factory = await ethers.getContractFactory("WarrantyNFT", admin);
  let contract;
  await measure("Deploy contract", async () => {
    contract = await Factory.deploy();
    return contract.deploymentTransaction();
  });
  if (!(await waitForCode(await contract.getAddress()))) fail("The RPC service does not see the new contract yet. Try again in a minute.");
  const { shop, buyer, newOwner, funded } = await getActors(admin);
  if (funded) steps.push({ step: "(funding the test buyer)", note: formatEth(funded) });

  const end = async (seconds) => (await ethers.provider.getBlock("latest")).timestamp + seconds;
  await measure("Register shop", () => withGasBuffer(contract.connect(admin).registerShopWithName, shop.address, "Elkor Riga"));
  await measure("Issue warranty (mint)", async () =>
    withGasBuffer(contract.connect(shop).mintWarranty, buyer.address, ethers.id("MEASURE-1"), "Laptop X15", await end(2 * YEAR))
  );
  await measure("Resale (transfer)", () => withGasBuffer(contract.connect(buyer).transferFrom, buyer.address, newOwner, 1n));
  await measure("Issue 2nd warranty", async () =>
    withGasBuffer(contract.connect(shop).mintWarranty, buyer.address, ethers.id("MEASURE-2"), "Phone", await end(YEAR))
  );
  await measure("Void mistaken warranty", () => withGasBuffer(contract.connect(shop).voidWarranty, 2n));
  await measure("Block shop", () => withGasBuffer(contract.connect(admin).removeShop, shop.address));

  // --- Free checks: how long does the repair service wait? -------------------------------------
  const hash = ethers.id("MEASURE-1");
  const [, owner, , valid] = await eventually(
    () => contract.checkWarranty(hash),
    (r) => r?.[1] === newOwner
  );
  if (owner !== newOwner || !valid) fail("Check failed: the measured warranty does not show the new owner as valid.");
  async function timeCalls(fn) {
    await fn(); // warm-up, not counted
    const ms = [];
    for (let i = 0; i < CHECK_RUNS; i++) {
      const t = performance.now();
      await fn();
      ms.push(performance.now() - t);
    }
    return { runs: CHECK_RUNS, medianMs: round(median(ms)), minMs: round(Math.min(...ms)), maxMs: round(Math.max(...ms)) };
  }
  const checks = {
    checkWarranty: await timeCalls(() => contract.checkWarranty(hash)),
    warrantyDetailsBySerial: await timeCalls(() => contract.warrantyDetailsBySerial(hash)),
    warrantiesOf: await timeCalls(() => contract.warrantiesOf(newOwner)),
  };
  const checkGas = Number(await contract.checkWarranty.estimateGas(hash));
  console.log("");
  for (const [fn, r] of Object.entries(checks)) {
    console.log(`  ${fn.padEnd(26)} median ${r.medianMs} ms (min ${r.minMs}, max ${r.maxMs}, ${r.runs} runs) – free`);
  }

  // --- Report ----------------------------------------------------------------------------------
  const eur = (gas, gwei) => (gas * gwei * 1e-9 * ETH_PRICE_EUR).toFixed(gas * gwei * 1e-9 * ETH_PRICE_EUR < 0.1 ? 4 : 2);
  const txSteps = steps.filter((s) => s.gasUsed);
  const timeNote = isInMemory()
    ? "Times are from the in-memory test network (no real blocks), so they are not realistic; run `npm run measure:sepolia` for real confirmation times."
    : `Times are from sending the transaction until 1 confirmation on ${network.name}.`;

  const lines = [
    `# Measurements – ${network.name}`,
    "",
    `Measured ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC on ${network.name} (chain ${chainId}), Solidity 0.8.24 with optimizer (200 runs).`,
    "",
    "## Transactions",
    "",
    `| Step | Gas used | Time (s) | ${GAS_PRICES_GWEI.map((g) => `Mainnet € at ${g} gwei`).join(" | ")} |`,
    `|---|---:|---:|${GAS_PRICES_GWEI.map(() => "---:").join("|")}|`,
    ...txSteps.map((s) => `| ${s.step} | ${s.gasUsed.toLocaleString("en-US")} | ${s.seconds} | ${GAS_PRICES_GWEI.map((g) => eur(s.gasUsed, g)).join(" | ")} |`),
    "",
    `Euro values assume 1 ETH = ${ETH_PRICE_EUR} EUR (set ETH_PRICE_EUR and GAS_PRICES_GWEI in .env to the day's values). ${timeNote}`,
    "",
    "## Free checks (no transaction, no fee)",
    "",
    "| Function | Median (ms) | Min (ms) | Max (ms) | Runs |",
    "|---|---:|---:|---:|---:|",
    ...Object.entries(checks).map(([fn, r]) => `| ${fn} | ${r.medianMs} | ${r.minMs} | ${r.maxMs} | ${r.runs} |`),
    "",
    `A check would cost ${checkGas.toLocaleString("en-US")} gas if it were sent as a transaction, but read calls are free.`,
    "",
    "## Who pays what in one warranty's life",
    "",
    `- Shop: issuing ≈ ${txSteps.find((s) => s.step.startsWith("Issue warranty")).gasUsed.toLocaleString("en-US")} gas per sale.`,
    `- Buyer: a resale transfer ≈ ${txSteps.find((s) => s.step.startsWith("Resale")).gasUsed.toLocaleString("en-US")} gas.`,
    "- Repair service: checking is free.",
    `- Admin: registering a shop ≈ ${txSteps.find((s) => s.step === "Register shop").gasUsed.toLocaleString("en-US")} gas, once per shop.`,
  ];
  if (network.name === "sepolia") {
    lines.push("", "## Transactions on Etherscan", "", ...txSteps.map((s) => `- ${s.step}: https://sepolia.etherscan.io/tx/${s.tx}`));
  }

  const dir = path.join(ROOT, "results");
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, `measurements-${network.name}`);
  fs.writeFileSync(`${base}.md`, lines.join("\n") + "\n");
  fs.writeFileSync(
    `${base}.json`,
    JSON.stringify({ network: network.name, chainId: Number(chainId), measuredAt: new Date().toISOString(), ethPriceEur: ETH_PRICE_EUR, gasPricesGwei: GAS_PRICES_GWEI, steps, checks, checkGasIfTransaction: checkGas }, null, 2) + "\n"
  );
  console.log(`\n✔ Saved ${path.relative(ROOT, base)}.md and .json`);
}

runMain(main);
