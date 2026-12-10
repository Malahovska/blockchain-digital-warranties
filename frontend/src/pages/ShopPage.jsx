// OWNER: Person 1 – Shop page: issue a warranty at the moment of sale.
// The form checks the input against the contract's rules first, then mintWarranty() in api.js
// sends the warranty token to the buyer's wallet. The page shows "Warranty #<tokenId> issued",
// or why it failed (e.g. the wallet is not an approved shop).
// Dummy data: works right away. Real contract: your wallet must be registered as a shop on the Admin page.
import { useEffect, useRef, useState } from "react";
import { getAddress, isAddress, ZeroAddress } from "ethers";
import { isShop, mintWarranty } from "../api.js";
import { EXPLORER_URL, MAX_NAME_BYTES, MAX_WARRANTY_MONTHS, USE_DUMMY_DATA } from "../config.js";

const EMPTY_FORM = { serial: "", productName: "", buyer: "", months: "24" };
const FIELDS = ["serial", "productName", "buyer", "months"]; // screen order, to focus the first mistake
const PERIODS = [12, 24, 36, 60];

const short = (a) => a.slice(0, 6) + "…" + a.slice(-4);
const sameAddress = (a, b) => a.toLowerCase() === b.toLowerCase();
const formatDate = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** End of the same calendar day, `months` months from today (31 Jan + 1 month = end of February). */
function warrantyEnd(months, from = new Date()) {
  const daysInMonth = new Date(from.getFullYear(), from.getMonth() + months + 1, 0).getDate();
  return new Date(from.getFullYear(), from.getMonth() + months, Math.min(from.getDate(), daysInMonth), 23, 59, 59);
}

function validMonths(value) {
  const months = Number(value);
  return Number.isInteger(months) && months >= 1 && months <= MAX_WARRANTY_MONTHS ? months : null;
}

/** Checks the form by the same rules as the contract. Returns { errors, sale }. */
function checkForm(form) {
  const serial = form.serial.trim();
  const productName = form.productName.trim();
  const buyer = form.buyer.trim();
  const months = validMonths(form.months);
  const errors = {};

  if (!serial) errors.serial = "Enter the serial number printed on the product.";

  if (!productName) errors.productName = "Enter the product name.";
  else if (/["\\\x00-\x1f\x7f]/.test(productName)) errors.productName = 'Quotes ("), backslashes (\\) and control characters are not allowed.';
  else if (new TextEncoder().encode(productName).length > MAX_NAME_BYTES) {
    errors.productName = `Too long: at most ${MAX_NAME_BYTES} bytes (letters like ā or š count as 2).`;
  }

  if (!buyer) errors.buyer = "Enter the buyer's wallet address.";
  else if (!/^0x[0-9a-fA-F]{40}$/.test(buyer)) errors.buyer = "A wallet address is 0x followed by 40 characters (0–9, a–f).";
  else if (!isAddress(buyer)) errors.buyer = "This address has a typo: its capital letters do not match. Copy it again from the wallet.";
  else if (getAddress(buyer) === ZeroAddress) errors.buyer = "The zero address cannot own a warranty.";

  if (!months) errors.months = `Enter a whole number of months from 1 to ${MAX_WARRANTY_MONTHS}.`;

  return { errors, sale: { serial, productName, buyer: errors.buyer ? buyer : getAddress(buyer), months } };
}

export default function ShopPage({ account }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState(null); // { issued } after success, { error } after a failure
  const [shopCheck, setShopCheck] = useState(null); // { account, status: "yes" | "no" | "unknown" }
  const inputs = useRef({});
  const resultBox = useRef(null);

  // The result appears below the form: bring it into view.
  useEffect(() => {
    if (result) resultBox.current?.scrollIntoView({ block: "nearest" });
  }, [result]);

  // Real contract: show whether the connected wallet is an approved shop (the contract still decides).
  useEffect(() => {
    if (USE_DUMMY_DATA || !account) return;
    let active = true;
    isShop(account).then(
      (approved) => active && setShopCheck({ account, status: approved ? "yes" : "no" }),
      () => active && setShopCheck({ account, status: "unknown" }),
    );
    return () => { active = false; };
  }, [account]);
  const shopStatus = shopCheck?.account === account ? shopCheck.status : "checking";

  // A failure message belongs to the wallet that tried: drop it when the user switches wallet.
  useEffect(() => setResult((r) => (r?.error ? null : r)), [account]);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: "" }));
    setResult((r) => (r?.error ? null : r)); // an old error no longer fits the changed input
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (pending || !account) return;
    const { errors: found, sale } = checkForm(form);
    setErrors(found);
    setResult(null);
    const firstMistake = FIELDS.find((f) => found[f]);
    if (firstMistake) {
      inputs.current[firstMistake]?.focus();
      return;
    }

    setPending(true);
    try {
      const endDate = warrantyEnd(sale.months);
      const { tokenId, txHash } = await mintWarranty(sale.buyer, sale.serial, sale.productName, endDate);
      setResult({ issued: { ...sale, endDate, tokenId, txHash } });
      setShopCheck({ account, status: "yes" });
      setForm((f) => ({ ...EMPTY_FORM, months: f.months })); // keep the period for the next sale
    } catch (e) {
      if (e.revert?.name === "NotApprovedShop") setShopCheck({ account, status: "no" });
      setResult({ error: e.message });
    } finally {
      setPending(false);
    }
  }

  const months = validMonths(form.months);
  const inputProps = (field) => ({
    id: `sp-${field}`,
    ref: (el) => { inputs.current[field] = el; },
    value: form[field],
    onChange: (e) => update(field, e.target.value),
    "aria-invalid": Boolean(errors[field]),
    "aria-describedby": `sp-${field}-note`,
  });

  return (
    <section className="shop-page" aria-labelledby="shop-title">
      <div className="sp-heading">
        <div>
          <p className="sp-eyebrow"><Icon name="tag" /> SHOP</p>
          <h2 id="shop-title">Issue a warranty</h2>
          <p className="sp-lead">Create the buyer’s digital warranty at the moment of sale.</p>
        </div>
        <span className="sp-mode"><span />{USE_DUMMY_DATA ? "Demo workspace" : "Sepolia testnet"}</span>
      </div>

      <div className="sp-layout">
        <div className="sp-card">
          <Issuer account={account} status={shopStatus} />

          <form onSubmit={onSubmit} noValidate>
            <fieldset disabled={pending}>
              <legend className="sp-sr">Sale details</legend>
              <div className="sp-fields">
                <Field field="serial" label="Serial number" error={errors.serial}
                  hint="Exactly as printed on the product – letter case matters.">
                  <input {...inputProps("serial")} placeholder="e.g. SN-1003" autoComplete="off" autoCapitalize="none" spellCheck={false} />
                </Field>

                <Field field="productName" label="Product name" error={errors.productName}
                  hint={`Up to ${MAX_NAME_BYTES} characters. No personal data.`}>
                  <input {...inputProps("productName")} placeholder="e.g. Laptop X15" autoComplete="off" />
                </Field>

                <Field field="buyer" label="Buyer’s wallet address" error={errors.buyer} wide
                  hint="The warranty token is sent to this wallet."
                  action={USE_DUMMY_DATA && account && (
                    <button type="button" className="sp-link" onClick={() => update("buyer", account)}>Use my demo wallet</button>
                  )}>
                  <input {...inputProps("buyer")} className="sp-mono" placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck={false} />
                </Field>

                <Field field="months" label="Warranty period (months)" error={errors.months} wide
                  hint={months ? `Valid until ${formatDate(warrantyEnd(months))} (end of day).` : `From 1 to ${MAX_WARRANTY_MONTHS} months.`}>
                  <div className="sp-period">
                    <input {...inputProps("months")} type="number" inputMode="numeric" min="1" max={MAX_WARRANTY_MONTHS} step="1" />
                    <div className="sp-presets" role="group" aria-label="Common warranty periods">
                      {PERIODS.map((m) => (
                        <button key={m} type="button" aria-pressed={months === m} onClick={() => update("months", String(m))}>
                          {m / 12} {m === 12 ? "year" : "years"}
                        </button>
                      ))}
                    </div>
                  </div>
                </Field>
              </div>

              <div className="sp-submit">
                <button type="submit" className="sp-primary" disabled={!account}>
                  {pending ? <span className="sp-spinner" /> : <Icon name="check" />}
                  {pending ? "Issuing…" : "Issue warranty"}
                </button>
                <p>
                  {!account ? "Connect a wallet first."
                    : pending ? (USE_DUMMY_DATA ? "Issuing the demo warranty…" : "Confirm in MetaMask, then wait for the transaction (usually under 30 seconds).")
                      : USE_DUMMY_DATA ? "Demo: nothing is sent to a blockchain."
                        : "MetaMask will ask you to confirm and pay a small Sepolia fee."}
                </p>
              </div>
            </fieldset>
          </form>

          <div ref={resultBox}>
            <div role="status" aria-live="polite">
              {result?.issued && <Issued warranty={result.issued} account={account} />}
            </div>
            {result?.error && (
              <div className="sp-alert" role="alert">
                <Icon name="info" />
                <div><strong>The warranty was not issued</strong><p>{result.error}</p></div>
              </div>
            )}
          </div>
        </div>

        <aside className="sp-guide" aria-labelledby="sp-guide-title">
          <h3 id="sp-guide-title">How issuing works</h3>
          <ol>
            <li><span>1</span><div><strong>Enter the sale</strong><p>Serial number, product and the buyer’s wallet address.</p></div></li>
            <li><span>2</span><div><strong>Confirm</strong><p>{USE_DUMMY_DATA ? "In the demo the transaction is simulated." : "Approve the transaction in MetaMask."}</p></div></li>
            <li><span>3</span><div><strong>The buyer owns it</strong><p>It appears under “My warranties” and moves with the product when it is resold.</p></div></li>
          </ol>
          <div className="sp-guide-note">
            <Icon name="lock" />
            <p>The serial number never leaves this browser: only its hash is stored on the blockchain. No names or receipts are stored.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}

function Field({ field, label, hint, error, wide, action, children }) {
  return (
    <div className={`sp-field${wide ? " wide" : ""}`}>
      <div className="sp-label-row">
        <label htmlFor={`sp-${field}`}>{label}</label>
        {action}
      </div>
      {children}
      <p id={`sp-${field}-note`} className={error ? "sp-error-text" : "sp-hint"}>{error || hint}</p>
    </div>
  );
}

function Issuer({ account, status }) {
  if (!account) {
    return (
      <div className="sp-issuer">
        <span className="sp-issuer-icon"><Icon name="wallet" /></span>
        <div><span className="sp-small-label">ISSUING SHOP</span>
          <p>No wallet connected. Use <strong>Connect wallet</strong> at the top to connect the shop’s wallet.</p></div>
      </div>
    );
  }
  if (USE_DUMMY_DATA) {
    return (
      <div className="sp-issuer">
        <span className="sp-issuer-icon"><Icon name="wallet" /></span>
        <div><span className="sp-small-label">ISSUING SHOP</span>
          <p>Demo shop <span className="sp-tag">Simulated</span></p></div>
      </div>
    );
  }
  const tags = { checking: ["", "Checking…"], yes: ["ok", "Registered shop"], no: ["warn", "Not registered"], unknown: ["", "Status unknown"] };
  const [tone, text] = tags[status];
  return (
    <div className={`sp-issuer ${tone}`}>
      <span className="sp-issuer-icon"><Icon name="wallet" /></span>
      <div>
        <span className="sp-small-label">ISSUING SHOP</span>
        <p><code title={account}>{short(account)}</code> <span className={`sp-tag ${tone}`}>{text}</span></p>
        {status === "no" && <p className="sp-issuer-note">This wallet can’t issue warranties yet. Ask the admin to register it on the Admin page, or switch to the shop’s wallet in MetaMask.</p>}
      </div>
    </div>
  );
}

function Issued({ warranty, account }) {
  const { tokenId, productName, serial, buyer, endDate, txHash } = warranty;
  return (
    <div className="sp-success">
      <div className="sp-success-head">
        <span className="sp-success-icon"><Icon name="check" /></span>
        <div><strong>Warranty {tokenId ? `#${tokenId} ` : ""}issued</strong><p>The warranty token is now in the buyer’s wallet.</p></div>
      </div>
      <dl>
        <div><dt>Product</dt><dd>{productName}</dd></div>
        <div><dt>Serial number</dt><dd><code>{serial}</code></dd></div>
        <div className="wide"><dt>Buyer</dt><dd><code>{buyer}</code></dd></div>
        <div><dt>Valid until</dt><dd>{formatDate(endDate)}</dd></div>
      </dl>
      <p className="sp-next">
        Check it on the <strong>Repair service</strong> page with serial <code>{serial}</code>
        {account && sameAddress(buyer, account) ? <>, or open <strong>My warranties</strong></> : null}.
      </p>
      {txHash && (
        <a className="sp-tx" href={`${EXPLORER_URL}/tx/${txHash}`} target="_blank" rel="noreferrer">
          View the transaction on Etherscan <Icon name="external" />
        </a>
      )}
    </div>
  );
}

function Icon({ name }) {
  const paths = {
    tag: <><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z" /><circle cx="7.5" cy="7.5" r="1.5" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v1" /></>,
    wallet: <><path d="M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7" /><path d="M20 11h-5v6h5m-3-3h.01" /></>,
    lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
    external: <path d="M14 4h6v6m0-6-9 9m7 1v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  };
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
  );
}
