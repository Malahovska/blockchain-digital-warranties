// ONE place where the pages talk to the blockchain. OWNER: Person 1.
// Every page only calls these functions, so switching USE_DUMMY_DATA in config.js
// moves the whole app from fake data to the real contract.
import { BrowserProvider, Contract, id } from "ethers";
import { USE_DUMMY_DATA, CONTRACT_ADDRESS, SEPOLIA_CHAIN_ID } from "./config.js";
import { WARRANTY_ABI } from "./abi.js";
import { dummyState, DUMMY_ME } from "./dummyData.js";

// The serial number never leaves the browser: only its keccak256 hash goes to the contract.
export const hashSerial = (serial) => id(serial.trim());

const nowSec = () => Math.floor(Date.now() / 1000);
const wait = (ms = 400) => new Promise((r) => setTimeout(r, ms));

// ---------- Wallet ----------

export async function connectWallet() {
  if (USE_DUMMY_DATA) return DUMMY_ME;
  if (!window.ethereum) throw new Error("MetaMask is not installed.");
  await window.ethereum.request({ method: "eth_requestAccounts" });
  await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: SEPOLIA_CHAIN_ID }] });
  const signer = await new BrowserProvider(window.ethereum).getSigner();
  return signer.getAddress();
}

async function contract(withSigner) {
  if (!CONTRACT_ADDRESS) throw new Error("No contract address yet – deploy first (scripts/deploy.js).");
  const provider = new BrowserProvider(window.ethereum);
  return new Contract(CONTRACT_ADDRESS, WARRANTY_ABI, withSigner ? await provider.getSigner() : provider);
}

// ---------- Admin (Person 3's admin page) ----------

export async function registerShop(shop) {
  if (USE_DUMMY_DATA) { await wait(); if (!dummyState.shops.includes(shop)) dummyState.shops.push(shop); return; }
  await (await (await contract(true)).registerShop(shop)).wait();
}

export async function removeShop(shop) {
  if (USE_DUMMY_DATA) { await wait(); dummyState.shops = dummyState.shops.filter((s) => s !== shop); return; }
  await (await (await contract(true)).removeShop(shop)).wait();
}

export async function isShop(address) {
  if (USE_DUMMY_DATA) return dummyState.shops.includes(address);
  return (await contract(false)).isShop(address);
}

// ---------- Shop (Person 1's shop page) ----------

/** endDate = JavaScript Date. Returns the new tokenId (as a string). */
export async function mintWarranty(buyer, serial, productName, endDate) {
  const end = Math.floor(endDate.getTime() / 1000);
  if (USE_DUMMY_DATA) {
    await wait();
    if (dummyState.warranties.some((w) => w.serial === serial.trim())) throw new Error("This serial number already has a warranty.");
    const w = { tokenId: dummyState.nextId++, serial: serial.trim(), productName, endDate: end, issuer: "0xShop0000000000000000000000000000000000002", owner: buyer };
    dummyState.warranties.push(w);
    return String(w.tokenId);
  }
  const c = await contract(true);
  const receipt = await (await c.mintWarranty(buyer, hashSerial(serial), productName, end)).wait();
  const log = receipt.logs.map((l) => { try { return c.interface.parseLog(l); } catch { return null; } })
    .find((p) => p && p.name === "WarrantyIssued");
  return log ? log.args.tokenId.toString() : "";
}

// ---------- Buyer (Person 2's buyer page) ----------

/** Returns [{ tokenId, productName, endDate (Date), issuer, valid }] */
export async function getMyWarranties(owner) {
  if (USE_DUMMY_DATA) {
    await wait();
    return dummyState.warranties.filter((w) => w.owner === owner).map((w) => ({
      tokenId: String(w.tokenId), productName: w.productName, endDate: new Date(w.endDate * 1000),
      issuer: w.issuer, valid: nowSec() <= w.endDate,
    }));
  }
  const c = await contract(false);
  const ids = await c.warrantiesOf(owner);
  return Promise.all(ids.map(async (tokenId) => {
    const w = await c.getWarranty(tokenId);
    return { tokenId: tokenId.toString(), productName: w.productName, endDate: new Date(Number(w.endDate) * 1000), issuer: w.issuer, valid: w.valid };
  }));
}

export async function transferWarranty(from, to, tokenId) {
  if (USE_DUMMY_DATA) { await wait(); const w = dummyState.warranties.find((x) => String(x.tokenId) === String(tokenId)); if (w) w.owner = to; return; }
  await (await (await contract(true)).transferFrom(from, to, tokenId)).wait();
}

// ---------- Repair service (Person 3's repair page) ----------

/** Returns { issuer, owner, endDate (Date), valid } or null if there is no warranty. */
export async function checkWarranty(serial) {
  if (USE_DUMMY_DATA) {
    await wait();
    const w = dummyState.warranties.find((x) => x.serial === serial.trim());
    return w ? { issuer: w.issuer, owner: w.owner, endDate: new Date(w.endDate * 1000), valid: nowSec() <= w.endDate } : null;
  }
  try {
    const r = await (await contract(false)).checkWarranty(hashSerial(serial));
    return { issuer: r.issuer, owner: r.owner, endDate: new Date(Number(r.endDate) * 1000), valid: r.valid };
  } catch {
    return null; // the contract reverts when the serial has no warranty
  }
}
