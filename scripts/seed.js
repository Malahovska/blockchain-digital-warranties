// Prepares the deployed contract for the demo. OWNER: Person 5.
//
//   npm run seed:sepolia     (or: npx hardhat run scripts/seed.js --network localhost)
//
// Reads from .env:
//   DEMO_SHOPS          shop wallets to approve, as address:Name pairs separated by commas,
//                       e.g. 0xAbc...123:Elkor Riga,0xDef...456:RD Electronics
//   DEMO_BUYER_ADDRESS  (optional) a buyer wallet. If set, the admin wallet is also approved
//                       as "Demo shop" and issues the same sample warranties as the dummy data:
//                         SN-1001  Laptop X15       valid for 2 years
//                         SN-1002  Headphones Pro   ends 5 minutes after seeding → "expired" in the demo
//                       SN-9999 is never issued, so it shows "no warranty".
//
// The script can be run again safely: it skips shops that are already approved and serial
// numbers that already have a warranty.
const { ethers } = require("hardhat");
const { checkNetwork, deployedContract, fail, runMain, formatEth, revertName, withGasBuffer, explorerLink } = require("./lib");

const SAMPLES = [
  { serial: "SN-1001", productName: "Laptop X15", seconds: 2 * 365 * 24 * 3600 },
  { serial: "SN-1002", productName: "Headphones Pro", seconds: 5 * 60 },
];

/** "0xA:Elkor Riga, 0xB" → [{ address, name }] with clear errors for typos. */
function parseShops(text) {
  if (!text || !text.trim()) return [];
  return text.split(",").map((part) => {
    const [rawAddress, ...nameParts] = part.trim().split(":");
    const name = nameParts.join(":").trim();
    if (!ethers.isAddress(rawAddress.trim())) fail(`DEMO_SHOPS: "${rawAddress}" is not a wallet address.`);
    if (Buffer.byteLength(name, "utf8") > 64) fail(`DEMO_SHOPS: the name "${name}" is longer than 64 bytes.`);
    return { address: ethers.getAddress(rawAddress.trim()), name };
  });
}

async function send(label, txPromise) {
  const tx = await txPromise;
  process.stdout.write(`  ${label} ... `);
  try {
    const receipt = await tx.wait();
    console.log(`done (gas ${receipt.gasUsed})`);
    return receipt;
  } catch (err) {
    console.log("failed");
    fail(`${label} failed on the blockchain: ${err.shortMessage || err.message}\n  Transaction: ${explorerLink("tx", tx.hash) || tx.hash}`);
  }
}

async function main() {
  const { signer } = await checkNetwork();
  const admin = await signer.getAddress();
  const contract = await deployedContract();
  console.log(`Contract: ${await contract.getAddress()}`);
  console.log(`Admin:    ${admin}  (${formatEth(await ethers.provider.getBalance(admin))})`);
  if ((await contract.owner()) !== admin) {
    fail(`The account in .env (${admin}) is not the admin of this contract (${await contract.owner()}).`);
  }

  const shops = parseShops(process.env.DEMO_SHOPS);
  const buyerText = (process.env.DEMO_BUYER_ADDRESS || "").trim();
  if (buyerText && !ethers.isAddress(buyerText)) fail(`DEMO_BUYER_ADDRESS "${buyerText}" is not a wallet address.`);
  const buyer = buyerText ? ethers.getAddress(buyerText) : null;
  if (buyer === admin) fail("DEMO_BUYER_ADDRESS must be a different wallet than the admin (a shop cannot be its own buyer).");
  if (!shops.length && !buyer) {
    fail("Nothing to do. Set DEMO_SHOPS and/or DEMO_BUYER_ADDRESS in .env (see the top of scripts/seed.js).");
  }
  if (await contract.paused()) fail("Issuing is paused on this contract. Unpause it first.");

  // --- 1. Shops -----------------------------------------------------------------------------
  const toApprove = [...shops];
  if (buyer) toApprove.push({ address: admin, name: "Demo shop" });
  console.log("\nShops:");
  for (const { address, name } of toApprove) {
    if (await contract.isShop(address)) {
      console.log(`  ${address} already approved – skipped`);
      continue;
    }
    try {
      await send(`approve ${address}${name ? ` as "${name}"` : ""}`, withGasBuffer(contract.registerShopWithName, address, name));
    } catch (err) {
      const reason = revertName(contract, err);
      if (reason === "AlreadyRegistered") {
        console.log(`  ${address} already approved – skipped`);
        continue;
      }
      fail(`Could not approve ${address}: ${reason || err.shortMessage || err.message}`);
    }
  }

  // --- 2. Sample warranties --------------------------------------------------------------------
  if (buyer) {
    console.log(`\nSample warranties for ${buyer}:`);
    for (const { serial, productName, seconds } of SAMPLES) {
      const hash = ethers.id(serial);
      if ((await contract.tokenIdOfSerial(hash)) !== 0n) {
        console.log(`  ${serial} already has a warranty – skipped`);
        continue;
      }
      const { timestamp } = await ethers.provider.getBlock("latest");
      try {
        await send(`issue ${serial} (${productName})`, withGasBuffer(contract.mintWarranty, buyer, hash, productName, timestamp + seconds));
      } catch (err) {
        const reason = revertName(contract, err);
        if (reason === "SerialAlreadyHasWarranty") {
          console.log(`  ${serial} already has a warranty – skipped`);
          continue;
        }
        fail(`Could not issue ${serial}: ${reason || err.shortMessage || err.message}`);
      }
    }
  }

  // --- 3. Summary ------------------------------------------------------------------------------
  console.log("\nApproved shops now:");
  for (const address of await contract.getShops()) {
    const info = await contract.shopInfo(address);
    if (info.approved) console.log(`  ${address}  ${info.name || "(no name)"}  – ${info.warrantiesIssued} issued`);
  }
  console.log(`Warranties in the contract: ${await contract.totalSupply()}`);
}

runMain(main);
