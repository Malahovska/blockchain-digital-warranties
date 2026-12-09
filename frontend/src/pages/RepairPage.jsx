// OWNER: Person 3 – Repair service page.
import { useEffect, useRef, useState } from "react";
import { checkWarranty } from "../api.js";
import { USE_DUMMY_DATA } from "../config.js";

function Icon({ name, ...props }) {
  const paths = {
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    shield: <><path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z" /><path d="m8 12 3 3 5-6" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
    arrow: <><path d="M5 12h14m-5-5 5 5-5 5" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v1" /></>,
  };
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

function WalletField({ label, address }) {
  const [copyState, setCopyState] = useState("");
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      if (active.current) setCopyState("Copied");
    } catch {
      if (active.current) setCopyState("Copy unavailable. Select the address to copy it.");
    }
  }
  return <div className="rp-wallet">
    <dt className="rp-wallet-label"><span>{label}</span>
      <button type="button" className="rp-copy" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
        <Icon name={copyState === "Copied" ? "check" : "copy"} /><span>{copyState === "Copied" ? "Copied" : "Copy"}</span>
      </button>
    </dt>
    <dd><code translate="no">{address}</code></dd>
    <dd className={copyState === "Copied" ? "rp-sr" : "rp-copy-feedback"} role="status">{copyState}</dd>
  </div>;
}

const samples = [
  { serial: "SN-1001", label: "Valid warranty" },
  { serial: "SN-1002", label: "Expired warranty" },
  { serial: "SN-9999", label: "No record" },
];

export default function RepairPage() {
  const [serial, setSerial] = useState("");
  const [result, setResult] = useState(undefined);
  const [error, setError] = useState("");
  const [inputError, setInputError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkedAt, setCheckedAt] = useState(null);
  const request = useRef(0);
  const busy = useRef(false);
  const inputRef = useRef(null);

  useEffect(() => () => { request.current += 1; }, []);

  function editSerial(value) {
    // Cancel presentation of older reads; no serial history or browser storage.
    request.current += 1;
    busy.current = false;
    setLoading(false);
    setSerial(value);
    setResult(undefined);
    setCheckedAt(null);
    setError("");
    setInputError(false);
  }

  async function check(value = serial) {
    if (busy.current) return;
    setResult(undefined);
    setCheckedAt(null);
    setError("");
    setInputError(false);
    if (!value.trim()) {
      setInputError(true);
      setError("Enter the serial number printed on the product or its packaging.");
      inputRef.current?.focus();
      return;
    }
    const currentRequest = ++request.current;
    busy.current = true;
    setLoading(true);
    try {
      // api.js trims and hashes once, exactly as at issuance.
      const warranty = await checkWarranty(value);
      if (currentRequest !== request.current) return;
      if (warranty === null) {
        // The real API currently catches ALL errors as null. Person 1 must
        // distinguish verified missing records before this guard can be removed.
        if (!USE_DUMMY_DATA) throw new Error("unverified-lookup");
        setResult(null);
      } else {
        // api.js converts Unix seconds (including ethers bigint) into Date.
        if (!(warranty?.endDate instanceof Date) || !Number.isFinite(warranty.endDate.getTime()) ||
            typeof warranty.valid !== "boolean" || !warranty.issuer || !warranty.owner) {
          throw new Error("invalid-response");
        }
        const status = warranty.valid ? "VALID"
          : warranty.endDate.getTime() < Date.now() ? "EXPIRED" : "NOT VALID";
        setResult({ ...warranty, status });
      }
      setCheckedAt(new Date());
    } catch {
      if (currentRequest === request.current) {
        setError("We couldn’t verify this warranty. Check your connection and network, then try again. An unavailable record does not mean there is no warranty.");
      }
    } finally {
      if (currentRequest === request.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }

  function trySample(value) {
    editSerial(value);
    check(value);
  }

  const tone = result?.status === "VALID" ? "valid" : result ? "expired" : "neutral";
  const announcement = loading ? "Checking warranty…" : error ? "" : result === null
    ? "No warranty found." : result ? `Warranty ${result.status.toLowerCase()}. Current owner and expiry are available below.` : "";
  const remaining = result && checkedAt ? Math.ceil((result.endDate.getTime() - checkedAt.getTime()) / 86400000) : 0;

  return (
    <section className="repair-page" aria-labelledby="repair-title">
      <style>{styles}</style>
      <div className="rp-heading">
        <div>
          <div className="rp-eyebrow"><Icon name="shield" /> REPAIR WORKSPACE</div>
          <h2 id="repair-title">Warranty verification</h2>
          <p>Check warranty status and confirm ownership before a repair.</p>
        </div>
        <span className="rp-mode"><span />{USE_DUMMY_DATA ? "Demo workspace" : "Sepolia testnet"}</span>
      </div>

      <div className="rp-layout">
        <div className="rp-main">
          <div className="rp-card rp-search-card">
            <div className="rp-card-title"><span className="rp-step">01</span><h3>Find a warranty</h3></div>
            <form onSubmit={(event) => { event.preventDefault(); check(); }} noValidate>
              <label htmlFor="repair-serial">Product serial number</label>
              <div className="rp-search-row">
                <div className="rp-input-wrap"><Icon name="search" />
                  <input id="repair-serial" name="serial" ref={inputRef} value={serial}
                    onChange={(event) => editSerial(event.target.value)} placeholder="e.g. SN-1001…"
                    autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={inputError}
                    aria-describedby={inputError ? "repair-error" : "repair-hint"} />
                </div>
                <button className="rp-primary" type="submit" disabled={loading}>
                  {loading ? <span className="rp-spinner" /> : <Icon name="search" />}
                  {loading ? "Checking…" : "Check warranty"}
                </button>
              </div>
              <div className="rp-input-footer"><p id="repair-hint">Enter the serial exactly as issued. Letter case matters.</p>
                {serial && <button type="button" className="rp-text-button" onClick={() => { editSerial(""); inputRef.current?.focus(); }}>Clear</button>}
              </div>
            </form>
            {error && <div id="repair-error" className="rp-error" role="alert">
              <Icon name="info" /><div><strong>{inputError ? "Serial number needed" : "Lookup unavailable"}</strong><p>{error}</p>
                {!inputError && <button type="button" className="rp-text-button" onClick={() => check()}>Try again <Icon name="arrow" /></button>}
              </div>
            </div>}
            {USE_DUMMY_DATA && <div className="rp-samples">
              <span className="rp-small-label">EXPLORE THE DEMO</span>
              <div>{samples.map((sample) => <button type="button" key={sample.serial}
                disabled={loading} onClick={() => trySample(sample.serial)} aria-label={`Try ${sample.serial}: ${sample.label}`}>
                <code>{sample.serial}</code><span>{sample.label}</span><Icon name="arrow" />
              </button>)}</div>
            </div>}
          </div>

          <div className="rp-result-label"><span className="rp-small-label">WARRANTY RESULT</span>
            {checkedAt && <span>Checked <time dateTime={checkedAt.toISOString()}>{checkedAt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time></span>}
          </div>
          <div className="rp-sr" role="status" aria-live="polite">{announcement}</div>
          {loading && <div className="rp-card rp-empty"><span className="rp-empty-icon"><span className="rp-spinner" /></span>
            <h3>Checking the warranty record</h3><p>Retrieving its current status and ownership.</p>
          </div>}
          {!loading && result === undefined && !error && <div className="rp-card rp-empty">
            <span className="rp-empty-icon"><Icon name="shield" /></span>
            <h3>Ready when you are</h3><p>Enter a serial number above to see the warranty status, current owner, and expiry date.</p>
            <div className="rp-empty-tags"><span>Status</span><span>Ownership</span><span>Expiry</span></div>
          </div>}
          {!loading && result === null && <div className="rp-card warranty-result rp-no-result">
            <span className="rp-empty-icon"><Icon name="search" /></span><span className="rp-status neutral">NO WARRANTY</span>
            <h3>No matching record</h3><p>There’s no warranty registered for this serial number. Check for typing errors or ask the issuing shop to confirm the record.</p>
            <button type="button" className="rp-secondary" onClick={() => { inputRef.current?.focus(); inputRef.current?.select(); }}>Review serial number <Icon name="arrow" /></button>
          </div>}
          {!loading && result && <div className={`rp-card warranty-result ${tone}`}>
            <div className="rp-result-top">
              <span className="rp-result-icon"><Icon name={tone === "valid" ? "shield" : "clock"} /></span>
              <div><span className={`rp-status ${tone}`}>{result.status}</span>
                <h3>{tone === "valid" ? "Warranty is active" : result.status === "EXPIRED" ? "Warranty has expired" : "Warranty is not valid"}</h3>
              </div>
            </div>
            <p className="rp-result-summary">{tone === "valid" ? "An active record was returned for this product."
              : result.status === "EXPIRED" ? "The expiry date has passed. Contact the issuing shop about available repair options."
                : "This record was returned as invalid before its expiry date. The service has not provided a reason."}</p>
            <div className="rp-expiry"><div><span className="rp-small-label">WARRANTY EXPIRY</span>
              <p><time dateTime={result.endDate.toISOString()}>{result.endDate.toLocaleDateString(undefined, { dateStyle: "long" })}</time></p>
              <span>{result.endDate.toLocaleTimeString(undefined, { timeStyle: "long" })} · Your local time</span></div>
              {tone === "valid" && remaining > 0 && <span className="rp-days">{remaining.toLocaleString()}<small>days remaining at lookup</small></span>}
            </div>
            <dl className="rp-wallets">
              <WalletField key={`issuer-${result.issuer}-${checkedAt?.getTime()}`} label="Issuing shop wallet" address={result.issuer} />
              <WalletField key={`owner-${result.owner}-${checkedAt?.getTime()}`} label="Current owner wallet" address={result.owner} />
            </dl>
            <div className="rp-record-footer"><Icon name="info" /><span>{USE_DUMMY_DATA ? "Demo record · simulated data, no blockchain transaction" : "Status returned at lookup · check again for the latest ownership"}</span></div>
          </div>}
        </div>

        <aside className="rp-guide" aria-labelledby="repair-guide">
          <div className="rp-guide-icon"><Icon name="shield" /></div>
          <h3 id="repair-guide">Before you begin.</h3>
          <p>Use the record to verify the details before proceeding with a repair.</p>
          <ol>
            <li><span>1</span><div><strong>Find the serial</strong><p>Look on the product, packaging, or original sale record.</p></div></li>
            <li><span>2</span><div><strong>Review the record</strong><p>Check its status and expiry, then confirm the current owner’s wallet.</p></div></li>
            <li><span>3</span><div><strong>Confirm the next step</strong><p>Contact the issuing shop if details are missing or don’t match.</p></div></li>
          </ol>
          <div className="rp-guide-note"><Icon name="info" /><p>{USE_DUMMY_DATA
            ? "Try the sample serials to explore each result. Demo records reset when the app reloads."
            : "Only a hash of the serial is sent to the chain. This record does not verify the physical product."}</p></div>
        </aside>
      </div>
    </section>
  );
}

const styles = `
  .repair-page { --rp-ink:#182d25; --rp-muted:#596b62; --rp-line:#dfe6e0; color:var(--rp-ink); min-width:0; background:transparent; border:0; padding:12px 0 32px; border-radius:0; font-family:Arial,Helvetica,sans-serif; line-height:1.55; }
  .repair-page * { box-sizing:border-box; }
  .repair-page :is(h2,h3,p,dl,dd) { margin:0; }
  .repair-page button { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px; font:inherit; font-size:13px; font-weight:600; border-radius:8px; transition:background-color .15s,color .15s,border-color .15s; touch-action:manipulation; }
  .repair-page button:disabled { opacity:.55; cursor:not-allowed; }
  .repair-page button:disabled:hover { background:inherit; color:inherit; }
  .repair-page :is(button,input):focus-visible { outline:3px solid #2872a3; outline-offset:3px; }
  .repair-page svg { flex:none; }
  .repair-page .rp-heading { display:flex; justify-content:space-between; align-items:flex-start; gap:20px; margin:4px 0 28px; }
  .repair-page .rp-eyebrow { display:flex; align-items:center; gap:8px; font-size:10px; font-weight:700; letter-spacing:1.5px; color:#52695b; margin-bottom:12px; }
  .repair-page h2 { font-size:30px; letter-spacing:-1px; line-height:1.2; text-wrap:balance; max-width:540px; }
  .repair-page .rp-heading p { color:var(--rp-muted); font-size:14px; margin-top:10px; }
  .repair-page .rp-mode { display:inline-flex; align-items:center; gap:7px; padding:5px 10px; background:#fff; border:1px solid var(--rp-line); border-radius:20px; white-space:nowrap; font-size:11px; color:var(--rp-muted); margin-top:4px; }
  .repair-page .rp-mode>span { width:6px; height:6px; border-radius:50%; background:#9a6b24; }
  .repair-page .rp-layout { display:grid; grid-template-columns:minmax(0,1fr) 230px; gap:20px; align-items:start; }
  .repair-page .rp-main { min-width:0; }
  .repair-page .rp-card { border:1px solid var(--rp-line); background:#fff; border-radius:14px; box-shadow:0 2px 3px #183a2e04; overflow:hidden; }
  .repair-page .rp-search-card { padding:24px; }
  .repair-page .rp-card-title { display:flex; align-items:center; gap:10px; margin-bottom:22px; }
  .repair-page .rp-step { color:#52695b; background:#f0f4ef; border-radius:6px; padding:4px 7px; font-size:11px; font-weight:bold; }
  .repair-page h3 { font-size:17px; letter-spacing:-.3px; }
  .repair-page label { display:block; font-size:12px; font-weight:700; margin-bottom:8px; }
  .repair-page .rp-search-row { display:flex; gap:10px; flex-wrap:wrap; }
  .repair-page .rp-input-wrap { position:relative; flex:1 1 190px; min-width:0; }
  .repair-page .rp-input-wrap>svg { position:absolute; left:13px; top:14px; color:#738479; pointer-events:none; }
  .repair-page input { width:100%; min-width:0; height:48px; padding:12px 12px 12px 42px; border:1px solid #bbc9be; border-radius:8px; background:#fcfdfb; color:var(--rp-ink); font-size:16px; }
  .repair-page input::placeholder { color:#738479; }
  .repair-page input[aria-invalid=true] { border-color:#ac3a2f; }
  .repair-page .rp-primary { background:#183a2e; border-color:#183a2e; color:white; padding:11px 15px; }
  .repair-page .rp-primary:hover { background:#28573f; border-color:#28573f; }
  .repair-page .rp-primary:disabled:hover { background:#183a2e; color:white; }
  .repair-page .rp-input-footer { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:8px; min-height:30px; }
  .repair-page .rp-input-footer p { font-size:11px; color:var(--rp-muted); }
  .repair-page .rp-text-button { border:0; background:transparent; color:#245d42; padding:4px 0; text-decoration:underline; text-underline-offset:3px; min-height:36px; }
  .repair-page .rp-text-button:hover { color:#182d25; }
  .repair-page .rp-small-label { font-size:10px; letter-spacing:1.15px; font-weight:700; color:#596b62; }
  .repair-page .rp-samples { margin-top:20px; padding-top:16px; border-top:1px solid #edf0ea; }
  .repair-page .rp-samples>div { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
  .repair-page .rp-samples button { flex:1 1 145px; display:grid; grid-template-columns:1fr auto; text-align:left; justify-items:start; gap:2px 6px; padding:9px 11px; background:#f8faf7; border:1px solid #e5ebe2; color:#304c3b; font-size:11px; }
  .repair-page .rp-samples button>span { grid-column:1; font-weight:400; color:var(--rp-muted); font-size:10px; }
  .repair-page .rp-samples button>svg { grid-column:2; grid-row:1/3; width:15px; align-self:center; }
  .repair-page .rp-samples button:hover { background:#eef4eb; border-color:#94af9a; }
  .repair-page .rp-result-label { display:flex; justify-content:space-between; gap:8px; margin:25px 1px 10px; color:var(--rp-muted); font-size:10px; }
  .repair-page .rp-empty { padding:36px 25px; text-align:center; border-style:dashed; background:#fafcf9; }
  .repair-page .rp-empty-icon { width:48px; height:48px; display:flex; align-items:center; justify-content:center; background:#edf2e8; color:#637a56; border:1px solid #e1e9d8; border-radius:14px; margin:0 auto 15px; }
  .repair-page .rp-empty-icon>svg { width:24px; height:24px; }
  .repair-page .rp-empty p { font-size:12px; color:var(--rp-muted); max-width:330px; margin:8px auto 0; }
  .repair-page .rp-empty-tags { display:flex; justify-content:center; gap:8px; margin-top:20px; font-size:10px; color:#6a7b6e; }
  .repair-page .rp-empty-tags span { border:1px solid #e1e8dd; border-radius:5px; padding:3px 8px; background:#fff; }
  .repair-page .warranty-result { padding:24px; }
  .repair-page .warranty-result.valid { border-top:3px solid #34764d; }
  .repair-page .warranty-result.expired { border-top:3px solid #aa7235; }
  .repair-page .rp-result-top { display:flex; align-items:center; gap:13px; }
  .repair-page .rp-result-icon { display:flex; align-items:center; justify-content:center; width:46px; height:46px; border-radius:12px; color:#2e6b48; background:#edf5ee; flex:none; }
  .repair-page .expired .rp-result-icon { background:#fcf3e7; color:#916024; }
  .repair-page .rp-status { display:inline-block; font-size:9px; font-weight:700; letter-spacing:1px; border-radius:4px; padding:2px 6px; margin-bottom:5px; color:#28603f; background:#edf5ee; }
  .repair-page .rp-status.expired { color:#865a21; background:#fbf0df; }
  .repair-page .rp-status.neutral { background:#edf0ea; color:#596b62; }
  .repair-page .rp-result-summary { color:var(--rp-muted); font-size:12px; margin-top:16px; }
  .repair-page .rp-expiry { display:flex; justify-content:space-between; align-items:center; gap:20px; background:#f7f9f4; border:1px solid #e9eee4; border-radius:9px; padding:15px; margin:20px 0 8px; }
  .repair-page .rp-expiry p { font-size:18px; font-weight:600; margin:4px 0; letter-spacing:-.3px; }
  .repair-page .rp-expiry div>span:last-child { font-size:10px; color:var(--rp-muted); }
  .repair-page .rp-days { font-size:25px; font-weight:600; font-variant-numeric:tabular-nums; text-align:right; color:#366548; }
  .repair-page .rp-days small { display:block; font-size:9px; max-width:80px; line-height:1.4; font-weight:400; color:var(--rp-muted); }
  .repair-page .rp-wallet { padding:12px 0; border-bottom:1px solid #edf0ea; }
  .repair-page .rp-wallet-label { display:flex; justify-content:space-between; gap:10px; align-items:center; }
  .repair-page dt { font-size:11px; color:var(--rp-muted); }
  .repair-page dd { min-width:0; overflow-wrap:anywhere; font-size:12px; }
  .repair-page code { font-family:Consolas,monospace; }
  .repair-page .rp-copy { border:0; background:transparent; color:#52695b; font-size:10px; padding:5px; min-height:36px; }
  .repair-page .rp-copy svg { width:13px; height:13px; }
  .repair-page .rp-copy:hover { color:#183a2e; background:#edf2e8; }
  .repair-page .rp-record-footer { display:flex; gap:8px; align-items:flex-start; font-size:10px; color:var(--rp-muted); margin-top:16px; }
  .repair-page .rp-record-footer svg { width:14px; height:14px; margin-top:1px; }
  .repair-page .rp-no-result { text-align:center; padding:30px; }
  .repair-page .rp-no-result p { font-size:13px; color:var(--rp-muted); margin:10px auto 20px; max-width:390px; }
  .repair-page .rp-secondary { border-color:#c5d2c7; color:#245d42; background:#fff; }
  .repair-page .rp-secondary:hover { color:#183a2e; background:#f0f5eb; }
  .repair-page .rp-guide { padding:23px 20px; background:#edf1e8; border:1px solid #e0e6d9; border-radius:14px; }
  .repair-page .rp-guide-icon { color:#4b6a3b; margin-bottom:18px; }
  .repair-page .rp-guide h3 { font-size:20px; line-height:1.25; max-width:170px; }
  .repair-page .rp-guide>p { font-size:12px; color:var(--rp-muted); margin-top:12px; }
  .repair-page .rp-guide ol { list-style:none; margin:25px 0 0; padding:0; display:grid; gap:23px; }
  .repair-page .rp-guide li { display:flex; gap:10px; }
  .repair-page .rp-guide li>span { display:flex; justify-content:center; align-items:center; border-radius:50%; border:1px solid #ccd7c4; width:23px; height:23px; flex:none; font-size:10px; color:#5f7350; background:#f5f7f1; }
  .repair-page .rp-guide strong { font-size:12px; }
  .repair-page .rp-guide li p { font-size:11px; margin-top:5px; color:var(--rp-muted); }
  .repair-page .rp-guide-note { border-top:1px solid #d5dfcc; margin-top:26px; padding-top:18px; display:flex; gap:8px; color:#5b6b51; }
  .repair-page .rp-guide-note svg { width:15px; height:15px; margin-top:2px; }
  .repair-page .rp-guide-note p { font-size:10px; }
  .repair-page .rp-error { display:flex; gap:10px; background:#fff4f1; border:1px solid #efcfc6; color:#98382a; border-radius:8px; padding:12px; margin-top:14px; font-size:12px; }
  .repair-page .rp-error p { margin-top:4px; }
  .repair-page .rp-input-footer p,.repair-page .rp-guide li p { font-size:12px; }
  .repair-page .rp-result-summary,.repair-page .rp-empty p { font-size:13px; }
  .repair-page .rp-record-footer,.repair-page .rp-guide-note p,.repair-page .rp-samples button>span { font-size:11px; }
  .repair-page dt { font-size:12px; }
  .repair-page dd { font-size:13px; }
  .repair-page .rp-copy-feedback { font-size:11px; color:#98382a; }
  .repair-page .rp-spinner { width:17px; height:17px; border:2px solid currentColor; border-right-color:transparent; border-radius:50%; display:inline-block; animation:rp-spin .8s linear infinite; }
  .repair-page .rp-sr { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
  @keyframes rp-spin { to { transform:rotate(360deg); } }
  @media (prefers-reduced-motion:reduce) { .repair-page .rp-spinner { animation:none; } .repair-page button { transition:none; } }
  @media (max-width:760px) { .repair-page .rp-layout { grid-template-columns:1fr; } .repair-page .rp-guide { display:none; } .repair-page .rp-heading { flex-direction:column; gap:12px; } .repair-page h2 { font-size:28px; } }
  @media (max-width:420px) { .repair-page .rp-search-card,.repair-page .warranty-result { padding:18px; } .repair-page .rp-primary { width:100%; } .repair-page .rp-input-wrap { flex-basis:100%; } .repair-page .rp-samples button { flex-basis:100%; } .repair-page h2 { font-size:26px; } .repair-page .rp-expiry { flex-wrap:wrap; gap:12px; } .repair-page .rp-days { text-align:left; font-size:20px; } .repair-page .rp-days small { display:inline; margin-left:6px; } }
`;
