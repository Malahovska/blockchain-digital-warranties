// OWNER: Person 1 – Shop page: issue a warranty at the moment of sale.
// TODO Person 1:
//  - form fields: serial number, product name, buyer wallet address, warranty period (months)
//  - on submit: compute the end date and call mintWarranty(buyer, serial, productName, endDate)
//  - show "Warranty #<tokenId> issued", or the error message (e.g. shop not approved)
//  Dummy data: works right away. Real contract: your wallet must be registered as a shop on the Admin page.
import { useState } from "react";
import { mintWarranty } from "../api.js";

export default function ShopPage({ account }) {
  const [message, setMessage] = useState("");

  // Example call – replace with the real form:
  async function issueExample() {
    try {
      const end = new Date();
      end.setMonth(end.getMonth() + 24);
      const tokenId = await mintWarranty(account, "SN-" + Date.now(), "Example product", end);
      setMessage(`Warranty #${tokenId} issued`);
    } catch (e) {
      setMessage("Error: " + e.message);
    }
  }

  return (
    <section>
      <h2>Issue a warranty</h2>
      <p>TODO Person 1: build the form here.</p>
      <button onClick={issueExample}>Issue example warranty</button>
      {message && <p>{message}</p>}
    </section>
  );
}
