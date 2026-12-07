// App shell: wallet connect + navigation. OWNER: Person 1.
import { useState } from "react";
import { connectWallet } from "./api.js";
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
  const [error, setError] = useState("");
  const Current = PAGES.find((p) => p.key === page).Component;

  async function onConnect() {
    setError("");
    try { setAccount(await connectWallet()); } catch (e) { setError(e.message); }
  }

  return (
    <div className="app">
      <header>
        <h1>Digital Warranties</h1>
        {USE_DUMMY_DATA && <span className="badge">Dummy data mode</span>}
        <button onClick={onConnect}>{account ? short(account) : "Connect wallet"}</button>
      </header>
      <nav>
        {PAGES.map((p) => (
          <button key={p.key} className={p.key === page ? "active" : ""} onClick={() => setPage(p.key)}>{p.label}</button>
        ))}
      </nav>
      {error && <p className="error">{error}</p>}
      <main>
        {account ? <Current account={account} /> : <p>Connect your wallet to start.</p>}
      </main>
    </div>
  );
}

export const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");
