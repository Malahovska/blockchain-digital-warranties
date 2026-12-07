// OWNER: Person 3 – Admin page: approve or block shops.
// TODO Person 3:
//  - input for a shop wallet address + "Register shop" (registerShop) and "Block shop" (removeShop)
//  - "Is this a shop?" check with isShop(address)
//  - show success / error messages (only the admin wallet that deployed the contract may do this)
import { useState } from "react";
import { isShop } from "../api.js";

export default function AdminPage({ account }) {
  const [message, setMessage] = useState("");

  // Example call – replace with the real form:
  async function checkMe() {
    setMessage((await isShop(account)) ? "Your wallet is an approved shop." : "Your wallet is not a shop.");
  }

  return (
    <section>
      <h2>Manage shops</h2>
      <p>TODO Person 3: build the register / block form here.</p>
      <button onClick={checkMe}>Am I an approved shop?</button>
      {message && <p>{message}</p>}
    </section>
  );
}
