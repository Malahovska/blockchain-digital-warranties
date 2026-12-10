// ONE place where the pages talk to the blockchain. OWNER: Person 1.
// Every page only calls these functions, so switching USE_DUMMY_DATA in config.js
// moves the whole app from fake data to the real contract.
//
// Errors: every function throws an Error whose message is a short sentence a page can show
// as it is, e.g. "This wallet is not an approved shop. ...". The error also keeps `code`
// (e.g. "ACTION_REJECTED" when the user clicks Reject in MetaMask), `revert.name` (the
// contract error, e.g. "NotApprovedShop") and the original error in `cause`.
import { BrowserProvider, Contract, Interface, getAddress, id } from "ethers";
import { USE_DUMMY_DATA, CONTRACT_ADDRESS, SEPOLIA_CHAIN_ID } from "./config.js";
import { WARRANTY_ABI } from "./abi.js";
import { dummyState, DUMMY_ME, DUMMY_SHOP } from "./dummyData.js";

// The serial number never leaves the browser: only its keccak256 hash goes to the contract.
export const hashSerial = (serial) => id(serial.trim());

const nowSec = () => Math.floor(Date.now() / 1000);
const wait = (ms = 400) => new Promise((r) => setTimeout(r, ms));
const sameAddress = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const NO_METAMASK = "MetaMask is not installed. Install the MetaMask browser extension and reload the page.";

// ---------- Errors ----------

// Readable text for the contract's custom errors (contracts/WarrantyNFT.sol).
const CONTRACT_MESSAGES = {
  NotApprovedShop: "This wallet is not an approved shop. Ask the admin to register it on the Admin page.",
  BuyerCannotBeIssuer: "A shop cannot issue a warranty to its own wallet. Enter the buyer's wallet address.",
  SerialAlreadyHasWarranty: (args) => `This serial number already has a warranty (#${args[1]}).`,
  NoWarrantyForSerial: "There is no warranty for this serial number.",
  EmptySerial: "Enter the product's serial number.",
  EmptyProductName: "Enter the product name.",
  NameTooLong: (args) => `The name is too long: ${args[0]} bytes, at most ${args[1]} allowed.`,
  InvalidCharacterInName: 'The name cannot contain quotes ("), backslashes (\\) or control characters.',
  EndDateNotInFuture: "The warranty end date must be in the future.",
  WarrantyPeriodTooLong: "The warranty period is too long: at most 10 × 365 days.",
  InvalidAddress: "This wallet address cannot be used.",
  AlreadyRegistered: "This shop is already registered.",
  NotRegistered: "This wallet is not a registered shop.",
  NotIssuer: "Only the shop that issued this warranty can do this.",
  VoidWindowClosed: "The 24-hour window for cancelling this warranty has passed.",
  AlreadyTransferred: "This warranty has already been transferred, so it can no longer be cancelled.",
  EnforcedPause: "The admin has paused issuing new warranties. Try again later.",
  RenounceDisabled: "The admin role cannot be given up.",
  OwnableUnauthorizedAccount: "Only the admin wallet can do this.",
  ERC721InsufficientApproval: "Only the current owner can transfer this warranty.",
  ERC721IncorrectOwner: "This wallet does not own this warranty.",
  ERC721NonexistentToken: "This warranty does not exist.",
  ERC721InvalidReceiver: "This address cannot receive warranty tokens.",
  ERC721InvalidOwner: "This owner address is not valid.",
};

const contractInterface = new Interface(WARRANTY_ABI);

/** The contract error behind a failed call, e.g. { name: "NotApprovedShop", args }, or null. */
function revertOf(e) {
  if (e?.revert?.name) return e.revert; // read calls: ethers has decoded it already
  if (typeof e?.data !== "string" || e.data.length < 10) return null; // transactions: only raw data
  try {
    const parsed = contractInterface.parseError(e.data);
    return parsed && { name: parsed.name, args: parsed.args };
  } catch {
    return null;
  }
}

function contractMessage({ name, args }) {
  const message = CONTRACT_MESSAGES[name];
  if (typeof message === "function") return message(args);
  return message || `The contract rejected the request (${name}).`;
}

/** Readable text for wallet, network and other errors. */
function otherMessage(e) {
  const codes = [e?.code, e?.info?.error?.code, e?.error?.code]; // ethers code, MetaMask code
  const is = (code) => codes.includes(code);
  if (is("ACTION_REJECTED") || is(4001)) return "You rejected the request in MetaMask.";
  if (is(-32002)) return "MetaMask is already waiting for you. Open MetaMask and finish the earlier request.";
  if (is(4902)) return "MetaMask does not know the Sepolia network. Turn on “Show test networks” in MetaMask and try again.";
  if (is("INSUFFICIENT_FUNDS")) return "Not enough Sepolia ETH to pay the fee. Get free test ETH from a Sepolia faucet.";
  if (is("NETWORK_ERROR")) return "The network changed. Check that MetaMask is on Sepolia and try again.";
  if (is("BAD_DATA")) return "No warranty contract was found at the address in deployment.json on this network.";
  if (is("CALL_EXCEPTION")) return "The contract rejected the request.";
  return e?.shortMessage || e?.message || "Something went wrong. Please try again.";
}

function readable(e) {
  const revert = revertOf(e);
  const error = new Error(revert ? contractMessage(revert) : otherMessage(e), { cause: e });
  error.code = e?.code;
  error.revert = revert;
  return error;
}

/** Runs a real-contract call; any error comes out readable. */
async function run(fn) {
  try {
    return await fn();
  } catch (e) {
    throw readable(e);
  }
}

/** The same error the contract would give, for dummy data mode. */
const contractError = (name, args = []) => readable({ code: "CALL_EXCEPTION", revert: { name, args } });

// ---------- Wallet ----------

export async function connectWallet() {
  if (USE_DUMMY_DATA) return DUMMY_ME;
  if (!window.ethereum) throw new Error(NO_METAMASK);
  return run(async () => {
    await window.ethereum.request({ method: "eth_requestAccounts" });
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: SEPOLIA_CHAIN_ID }] });
    const signer = await new BrowserProvider(window.ethereum).getSigner();
    return signer.getAddress();
  });
}

/**
 * Follows MetaMask while the app is open: calls onChange(address) when the user switches
 * account, and onChange("") when the wallet disconnects or leaves Sepolia.
 * Returns a function that stops listening. Does nothing in dummy data mode.
 */
export function watchWallet(onChange) {
  const eth = window.ethereum;
  if (USE_DUMMY_DATA || !eth?.on) return () => {};
  const onAccounts = (accounts) => onChange(accounts?.length ? getAddress(accounts[0]) : "");
  const onChain = (chainId) => {
    if (BigInt(chainId) !== BigInt(SEPOLIA_CHAIN_ID)) onChange("");
  };
  eth.on("accountsChanged", onAccounts);
  eth.on("chainChanged", onChain);
  return () => {
    eth.removeListener("accountsChanged", onAccounts);
    eth.removeListener("chainChanged", onChain);
  };
}

async function contract(withSigner) {
  if (!CONTRACT_ADDRESS) throw new Error("No contract address yet – deploy first (scripts/deploy.js).");
  if (!window.ethereum) throw new Error(NO_METAMASK);
  const provider = new BrowserProvider(window.ethereum);
  const { chainId } = await provider.getNetwork();
  if (chainId !== BigInt(SEPOLIA_CHAIN_ID)) {
    throw new Error("MetaMask is on the wrong network. Press Connect wallet to switch to Sepolia.");
  }
  return new Contract(CONTRACT_ADDRESS, WARRANTY_ABI, withSigner ? await provider.getSigner() : provider);
}

// ---------- Admin (Person 3's admin page) ----------

export async function registerShop(shop) {
  if (USE_DUMMY_DATA) { await wait(); if (!dummyState.shops.some((s) => sameAddress(s, shop))) dummyState.shops.push(shop); return; }
  await run(async () => (await (await contract(true)).registerShop(shop)).wait());
}

export async function removeShop(shop) {
  if (USE_DUMMY_DATA) { await wait(); dummyState.shops = dummyState.shops.filter((s) => !sameAddress(s, shop)); return; }
  await run(async () => (await (await contract(true)).removeShop(shop)).wait());
}

export async function isShop(address) {
  if (USE_DUMMY_DATA) return dummyState.shops.some((s) => sameAddress(s, address));
  return run(async () => (await contract(false)).isShop(address));
}

// ---------- Shop (Person 1's shop page) ----------

/** endDate = JavaScript Date. Returns { tokenId, txHash } as strings (txHash is "" in dummy data mode). */
export async function mintWarranty(buyer, serial, productName, endDate) {
  const end = Math.floor(endDate.getTime() / 1000);
  if (USE_DUMMY_DATA) {
    await wait();
    // In dummy data mode the demo shop issues every warranty.
    if (sameAddress(buyer, DUMMY_SHOP)) throw contractError("BuyerCannotBeIssuer");
    const existing = dummyState.warranties.find((w) => w.serial === serial.trim());
    if (existing) throw contractError("SerialAlreadyHasWarranty", [hashSerial(serial), existing.tokenId]);
    const w = { tokenId: dummyState.nextId++, serial: serial.trim(), productName, endDate: end, issuer: DUMMY_SHOP, owner: buyer };
    dummyState.warranties.push(w);
    return { tokenId: String(w.tokenId), txHash: "" };
  }
  return run(async () => {
    const c = await contract(true);
    const receipt = await (await c.mintWarranty(buyer, hashSerial(serial), productName, end)).wait();
    const log = receipt.logs.map((l) => { try { return c.interface.parseLog(l); } catch { return null; } })
      .find((p) => p && p.name === "WarrantyIssued");
    return { tokenId: log ? log.args.tokenId.toString() : "", txHash: receipt.hash };
  });
}

// ---------- Buyer (Person 2's buyer page) ----------

/** Returns [{ tokenId, productName, endDate (Date), issuer, valid }] */
export async function getMyWarranties(owner) {
  if (USE_DUMMY_DATA) {
    await wait();
    return dummyState.warranties.filter((w) => sameAddress(w.owner, owner)).map((w) => ({
      tokenId: String(w.tokenId), productName: w.productName, endDate: new Date(w.endDate * 1000),
      issuer: w.issuer, valid: nowSec() <= w.endDate,
    }));
  }
  return run(async () => {
    const c = await contract(false);
    const ids = await c.warrantiesOf(owner);
    return Promise.all(ids.map(async (tokenId) => {
      const w = await c.getWarranty(tokenId);
      return { tokenId: tokenId.toString(), productName: w.productName, endDate: new Date(Number(w.endDate) * 1000), issuer: w.issuer, valid: w.valid };
    }));
  });
}

export async function transferWarranty(from, to, tokenId) {
  if (USE_DUMMY_DATA) { await wait(); const w = dummyState.warranties.find((x) => String(x.tokenId) === String(tokenId)); if (w) w.owner = to; return; }
  await run(async () => (await (await contract(true)).transferFrom(from, to, tokenId)).wait());
}

// ---------- Repair service (Person 3's repair page) ----------

/**
 * Returns { issuer, owner, endDate (Date), valid }, or null when the contract confirms that
 * this serial number has no warranty. Any other problem (no MetaMask, wrong network,
 * connection lost, ...) is thrown, so a failed lookup is never shown as "no warranty".
 */
export async function checkWarranty(serial) {
  if (USE_DUMMY_DATA) {
    await wait();
    const w = dummyState.warranties.find((x) => x.serial === serial.trim());
    return w ? { issuer: w.issuer, owner: w.owner, endDate: new Date(w.endDate * 1000), valid: nowSec() <= w.endDate } : null;
  }
  try {
    const r = await (await contract(false)).checkWarranty(hashSerial(serial));
    return { issuer: r.issuer, owner: r.owner, endDate: new Date(Number(r.endDate) * 1000), valid: r.valid };
  } catch (e) {
    if (revertOf(e)?.name === "NoWarrantyForSerial") return null; // the contract's "not found" answer
    throw readable(e);
  }
}
