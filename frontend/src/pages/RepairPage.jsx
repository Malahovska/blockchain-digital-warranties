// OWNER: Person 3 – Repair service page: check a warranty by serial number.
// TODO Person 3:
//  - input for the serial number + "Check" button -> checkWarranty(serial)
//  - show: issuing shop, current owner, end date, and a clear VALID / EXPIRED / NO WARRANTY result
//  Dummy data: try SN-1001 (valid), SN-1002 (expired), SN-9999 (none).
import { useState } from "react";
import { checkWarranty } from "../api.js";

export default function RepairPage() {
  const [result, setResult] = useState(undefined);

  // Example call – replace with the real form:
  async function checkExample() {
    setResult(await checkWarranty("SN-1001"));
  }

  return (
    <section>
      <h2>Check a warranty</h2>
      <p>TODO Person 3: build the check form here.</p>
      <button onClick={checkExample}>Check SN-1001</button>
      {result !== undefined && <pre>{JSON.stringify(result, null, 2)}</pre>}
    </section>
  );
}
