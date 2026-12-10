// App shell: wallet connect + navigation. OWNER: Person 1.
// Every page is shown even before a wallet is connected (the repair check needs no wallet);
// pages get `account` = "" until then.
import { useEffect, useRef, useState } from "react";
import { connectWallet, watchWallet } from "./api.js";
import { USE_DUMMY_DATA } from "./config.js";
import ShopPage from "./pages/ShopPage.jsx";
import BuyerPage from "./pages/BuyerPage.jsx";
import RepairPage from "./pages/RepairPage.jsx";
import AdminPage from "./pages/AdminPage.jsx";

const PAGES = [
  { key: "shop", label: "Shop", Component: ShopPage },
  { key: "buyer", label: "My warranties", Component: BuyerPage },
  { key: "repair", label: "Repair service", Component: RepairPage },
  { key: "admin", label: "Admin", Component: AdminPage },
];

export default function App() {
  const [page, setPage] = useState("shop");
  const [account, setAccount] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef(0);
  const Current = PAGES.find((p) => p.key === page).Component;

  // Real contract: follow account switches in MetaMask (admin → shop → buyer during the demo).
  // Leaving Sepolia or disconnecting gives "", so the pages ask to connect again.
  useEffect(() => watchWallet((next) => setAccount((current) => (current ? next : current))), []);

  async function onConnect() {
    setError("");
    setConnecting(true);
    try {
      setAccount(await connectWallet());
    } catch (e) {
      setError(e.message);
    } finally {
      setConnecting(false);
    }
  }

  // Once connected, the header shows a shortened address: a click copies the full one.
  async function onCopyAddress() {
    setError("");
    try {
      await navigator.clipboard.writeText(account);
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setError(`Could not copy automatically. Your wallet address: ${account}`);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z" /><path d="m8.5 12 2.5 2.5 4.5-5" />
            </svg>
          </span>
          <div>
            <h1>Digital Warranties</h1>
            <p>Product warranties as tokens on the blockchain</p>
          </div>
        </div>
        <div className="header-actions">
          {USE_DUMMY_DATA
            ? <span className="mode-badge demo" title="Fake data, no MetaMask needed. Set USE_DUMMY_DATA = false in config.js to use the contract.">Dummy data mode</span>
            : <span className="mode-badge">Sepolia testnet</span>}
          <span className="wallet">
            <button type="button" className={`wallet-button${account ? " connected" : ""}`}
              onClick={account ? onCopyAddress : onConnect} disabled={connecting}
              title={account ? `${account} (click to copy)` : undefined}>
              {connecting ? "Connecting…" : account ? short(account) : "Connect wallet"}
            </button>
            <span className="copied-tip" role="status">{copied ? "Address copied" : ""}</span>
          </span>
        </div>
      </header>

      <nav className="tabs" aria-label="Pages">
        {PAGES.map((p) => (
          <button key={p.key} type="button" className={p.key === page ? "active" : ""}
            aria-current={p.key === page ? "page" : undefined} onClick={() => setPage(p.key)}>
            {p.label}
          </button>
        ))}
      </nav>

      {error && <p className="app-error" role="alert">{error}</p>}
      <main>
        <Current account={account} />
      </main>
    </div>
  );
}

export const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");
