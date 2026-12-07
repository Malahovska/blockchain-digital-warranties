// OWNER: Person 2 – Buyer page: see my warranties and transfer one to a new owner.
// TODO Person 2:
//  - load getMyWarranties(account) and show a table: product, shop, end date, valid/expired
//  - per warranty: input for the new owner's wallet address + "Transfer" button
//    -> transferWarranty(account, newOwner, tokenId), then reload the list
//  Dummy data: the dummy wallet already owns 2 warranties (one valid, one expired).
import { useEffect, useState } from "react";
import { getMyWarranties } from "../api.js";

export default function BuyerPage({ account }) {
  const [warranties, setWarranties] = useState([]);

  useEffect(() => {
    getMyWarranties(account).then(setWarranties).catch((e) => console.error(e));
  }, [account]);

  return (
    <section>
      <h2>My warranties</h2>
      <p>TODO Person 2: replace this raw output with a table and a transfer form.</p>
      <pre>{JSON.stringify(warranties, null, 2)}</pre>
    </section>
  );
}
