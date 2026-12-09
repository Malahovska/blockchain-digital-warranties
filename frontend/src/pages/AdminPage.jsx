// OWNER: Person 3 – Admin page.
import { useEffect, useRef, useState } from "react";
import { getAddress, isAddress, ZeroAddress } from "ethers";
import { isShop, registerShop, removeShop } from "../api.js";
import { USE_DUMMY_DATA } from "../config.js";

function Icon({ name }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    wallet: <><path d="M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7" /><path d="M20 11h-5v6h5m-3-3h.01" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    block: <><circle cx="12" cy="12" r="9" /><path d="m6 6 12 12" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v1" /></>,
  };
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function describeError(error) {
  const code = error?.code ?? error?.info?.error?.code;
  const detail = error?.revert?.name || error?.reason || error?.shortMessage || error?.message || "";
  if (code === 4001 || code === "ACTION_REJECTED" || /user (rejected|denied)/i.test(detail)) {
    return "The wallet request was rejected. You can try again when ready.";
  }
  if (/OwnableUnauthorizedAccount|unauthorized|only.?owner|not.*owner|only.?admin/i.test(detail)) {
    return "This wallet is not authorized. Connect the contract administrator’s wallet to manage shops.";
  }
  if (code === 4902 || code === "NETWORK_ERROR" || /wrong network|network changed|chain.?id/i.test(detail)) {
    return "Check that your wallet is connected to Sepolia, then try again.";
  }
  if (code === "INSUFFICIENT_FUNDS") return "The admin wallet needs Sepolia test ETH for transaction gas.";
  if (code === "TIMEOUT" || code === "SERVER_ERROR" || code === -32002 || /rpc|fetch|disconnect|pending request/i.test(detail)) {
    return "The wallet or network provider could not complete the request. Check your connection and any pending wallet requests, then try again.";
  }
  const diagnostic = typeof detail === "string" && detail.length <= 180 ? detail : "";
  return `The operation could not be completed. ${diagnostic || "Check your wallet and network, then try again."}`;
}

function canonicalAddress(value) {
  const trimmed = value.trim();
  return isAddress(trimmed) && trimmed.toLowerCase() !== ZeroAddress.toLowerCase() ? getAddress(trimmed) : null;
}

function CopyAddress({ address }) {
  const [message, setMessage] = useState("");
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      if (active.current) setMessage("Copied");
    } catch {
      if (active.current) setMessage("Select the address above to copy it.");
    }
  }
  return <div className="ap-copy-row">
    <button type="button" className="ap-text-button" onClick={copy} aria-label="Copy submitted shop wallet">
      <Icon name={message === "Copied" ? "check" : "copy"} />{message === "Copied" ? "Copied" : "Copy address"}
    </button>
    <span role="status" className={message === "Copied" ? "ap-sr" : "ap-muted"}>{message}</span>
  </div>;
}

export default function AdminPage({ account }) {
  const [address, setAddress] = useState("");
  const [inputError, setInputError] = useState("");
  const [pending, setPending] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [activity, setActivity] = useState([]);
  const busy = useRef(false);
  const mounted = useRef(false);
  const inputRef = useRef(null);
  const confirmRef = useRef(null);
  const blockRef = useRef(null);
  const activityId = useRef(0);
  const canWrite = USE_DUMMY_DATA || Boolean(account);
  const currentAddress = canonicalAddress(address);
  const knownStatus = feedback?.address === currentAddress && !feedback?.error ? feedback?.registered : undefined;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { setConfirmation(null); }, [account]);
  useEffect(() => { if (confirmation) confirmRef.current?.focus(); }, [confirmation]);

  function validate(value) {
    const canonical = canonicalAddress(value);
    if (!canonical) {
      setInputError("Enter a valid, non-zero Ethereum wallet address. Use 0x followed by 40 hexadecimal characters and check mixed-case capitalization.");
      inputRef.current?.focus();
    }
    return canonical;
  }

  async function perform(action, value = address) {
    if (busy.current) return;
    setInputError("");
    const submittedAddress = validate(value);
    if (!submittedAddress) return;
    if (action !== "check" && !canWrite) {
      setInputError("Connect the administrator’s wallet using Connect wallet before changing shop permissions.");
      return;
    }
    setConfirmation(null);
    busy.current = true;
    setPending(action);
    let success = "";
    setFeedback({ address: submittedAddress });
    try {
      if (action !== "check") {
        // The shared wrappers resolve after tx.wait(); never claim submission
        // or confirmation before the lifecycle exposed by api.js supports it.
        await (action === "register" ? registerShop(submittedAddress) : removeShop(submittedAddress));
        success = `${USE_DUMMY_DATA ? "Demo update complete" : "Transaction confirmed"}: shop ${action === "register" ? "registered" : "blocked"}.`;
        if (mounted.current) {
          const entry = { id: ++activityId.current, address: submittedAddress, action, at: new Date() };
          setActivity((previous) => [entry, ...previous].slice(0, 5));
          setFeedback({ address: submittedAddress, success });
          setPending("refresh");
        }
      }
      // Always refresh the submitted address, including after edits during a write.
      const registered = await isShop(submittedAddress);
      if (typeof registered !== "boolean") throw new Error("The service returned an unexpected shop status.");
      if (mounted.current) setFeedback({ address: submittedAddress, success, registered, checkedAt: new Date() });
    } catch (error) {
      if (mounted.current) setFeedback({ address: submittedAddress, success,
        error: `${success ? "The update succeeded, but status refresh failed. " : ""}${describeError(error)}` });
    } finally {
      busy.current = false;
      if (mounted.current) setPending("");
    }
  }

  function editAddress(value) {
    setAddress(value);
    setInputError("");
    setConfirmation(null);
    if (!busy.current) setFeedback(null);
  }

  function requestBlock() {
    if (busy.current || !canWrite) return;
    setInputError("");
    const submitted = validate(address);
    if (submitted) setConfirmation(submitted);
  }

  const progress = pending === "check" ? "Checking shop status…"
    : pending === "refresh" ? "Refreshing confirmed shop status…"
      : USE_DUMMY_DATA ? "Applying demo update…" : "Waiting for wallet approval and transaction confirmation…";
  const announcement = pending ? progress : feedback?.error ? feedback.error
    : feedback ? `${feedback.success || ""} Shop ${feedback.registered ? "registered" : "not registered"}.` : "";
  const resultIsDifferent = feedback && currentAddress !== feedback.address;

  return (
    <section className="admin-page" aria-labelledby="admin-title">
      <style>{styles}</style>
      <div className="ap-heading">
        <div><div className="ap-eyebrow"><Icon name="grid" /> ADMINISTRATION</div>
          <h2 id="admin-title">Manage shops</h2><p>The right access, for the right shops.</p></div>
        <span className="ap-mode"><span />{USE_DUMMY_DATA ? "Demo workspace" : "Sepolia testnet"}</span>
      </div>
      <div className="ap-context"><Icon name="info" /><p>{USE_DUMMY_DATA
        ? "You’re in a demo workspace. Changes are simulated, and records reset on reload."
        : "Status checks are read-only. Only the contract administrator can change shop access."}</p></div>
      <div className="ap-layout">
        <div className="ap-main">
          <div className="ap-card ap-lookup">
            <div className="ap-card-heading"><span className="ap-icon-box"><Icon name="wallet" /></span>
              <div><h3>Shop wallet</h3><p>Look up a shop before changing its permissions.</p></div></div>
            <form onSubmit={(event) => { event.preventDefault(); perform("check"); }} noValidate>
              <label htmlFor="shop-address">Shop wallet address</label>
              <input id="shop-address" name="shopAddress" ref={inputRef} value={address} onChange={(event) => editAddress(event.target.value)}
                placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck={false}
                aria-invalid={Boolean(inputError)} aria-describedby={inputError ? "shop-input-error" : "shop-address-hint"} />
              <p id="shop-address-hint" className="ap-field-hint">Enter the full Ethereum wallet address. ENS names are not supported.</p>
              {inputError && <p id="shop-input-error" className="ap-input-error" role="alert">{inputError}</p>}
              <div className="ap-form-actions"><button className="ap-primary" type="submit" disabled={Boolean(pending)}>
                {pending === "check" ? <span className="ap-spinner" /> : <Icon name="check" />}
                {pending === "check" ? "Checking…" : "Check status"}</button>
                {USE_DUMMY_DATA && <button className="ap-text-button" type="button" disabled={Boolean(pending)}
                  onClick={() => { editAddress("0x1111111111111111111111111111111111111111"); inputRef.current?.focus(); }}>Use demo address <Icon name="arrow" /></button>}
              </div>
            </form>
            <div className="ap-sr" role="status" aria-live="polite">{announcement}</div>
            {!feedback && <div className="ap-awaiting"><span className="ap-status-dot" /><span>No shop selected</span><span>Check a wallet to see its registration status.</span></div>}
            {feedback && <div className={`shop-result ${feedback.registered ? "registered" : ""}`}>
              <div className="ap-result-top"><span className="ap-small-label">REGISTRY STATUS</span>
                {pending ? <span className="ap-status pending">IN PROGRESS</span>
                  : feedback.error ? <span className="ap-status unknown">STATUS UNAVAILABLE</span>
                    : <span className={`ap-status ${feedback.registered ? "registered" : ""}`}>{feedback.registered ? "REGISTERED" : "NOT REGISTERED"}</span>}
              </div>
              <p className="ap-result-address-label">Submitted shop wallet</p><code translate="no">{feedback.address}</code>
              {resultIsDifferent && <p className="ap-result-difference">This result is for the submitted wallet. Your input now contains a different address.</p>}
              {pending && <p className="ap-progress"><span className="ap-spinner" />{progress}</p>}
              {feedback.success && <p className="ap-success"><Icon name="check" />{feedback.success}</p>}
              {!pending && !feedback.error && <p className="ap-status-explanation">{feedback.registered
                ? "This wallet is registered as a shop." : "This wallet is not registered as a shop."}</p>}
              {feedback.error && <div className="ap-result-error"><Icon name="info" /><p>{feedback.error}</p></div>}
              {!pending && <div className="ap-result-tools">
                <CopyAddress key={feedback.address} address={feedback.address} />
                <button className="ap-text-button" type="button" onClick={() => perform("check", feedback.address)}>{feedback.error ? "Retry status check" : "Refresh status"} <Icon name="arrow" /></button>
              </div>}
              {feedback.checkedAt && <p className="ap-checked">Checked <time dateTime={feedback.checkedAt.toISOString()}>{feedback.checkedAt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time> · {USE_DUMMY_DATA ? "Demo registry" : "Sepolia registry"}</p>}
            </div>}
          </div>

          <div className="ap-permissions-label"><span className="ap-small-label">MANAGE PERMISSIONS</span><span>{USE_DUMMY_DATA ? "Simulated changes" : "Admin wallet required"}</span></div>
          {!canWrite && <p className="ap-connect-note">Use Connect wallet to enable register and block actions.</p>}
          <div className="ap-permissions">
            <div className="ap-card ap-permission">
              <span className="ap-permission-icon"><Icon name="plus" /></span><h3>Register a shop</h3>
              <p>Add this wallet to the shop registry so it can issue new warranties.</p>
              <button type="button" className="ap-secondary" disabled={Boolean(pending) || !canWrite || knownStatus === true}
                onClick={() => perform("register")}>Register shop <Icon name="plus" /></button>
              {knownStatus === true && <span className="ap-action-hint">Already registered at last check.</span>}
            </div>
            <div className="ap-card ap-permission">
              <span className="ap-permission-icon danger"><Icon name="block" /></span><h3>Block a shop</h3>
              <p id="block-consequence">Remove permission to issue new warranties.{USE_DUMMY_DATA ? " Existing demo records stay unchanged." : " Confirm the live contract’s effect on existing records before use."}</p>
              <button type="button" ref={blockRef} className="ap-danger" aria-describedby="block-consequence" aria-expanded={Boolean(confirmation)}
                disabled={Boolean(pending) || !canWrite || knownStatus === false} onClick={requestBlock}>Block shop <Icon name="block" /></button>
              {knownStatus === false && <span className="ap-action-hint">This wallet is not registered.</span>}
            </div>
          </div>
          {confirmation && <div className="ap-confirm" role="region" aria-labelledby="block-confirm-title">
            <Icon name="block" /><div><h3 id="block-confirm-title">Block this shop?</h3>
              <p>You’re removing issuing access for:</p><code translate="no">{confirmation}</code>
              <p>{USE_DUMMY_DATA ? "This is a demo change. You can register the shop again later." : "Your wallet will request approval. You can register the shop again later."}</p>
              <div><button type="button" ref={confirmRef} className="ap-danger-filled" onClick={() => perform("block", confirmation)} disabled={Boolean(pending)}>Confirm block</button>
                <button type="button" className="ap-secondary" onClick={() => { setConfirmation(null); blockRef.current?.focus(); }}>Cancel</button></div>
            </div>
          </div>}
        </div>

        <aside className="ap-sidebar">
          <div className="ap-card ap-activity" aria-labelledby="activity-title">
            <div className="ap-side-heading"><h3 id="activity-title">Session activity</h3><span>{activity.length}</span></div>
            <p className="ap-side-caption">Recent confirmed changes on this page.</p>
            {activity.length === 0 ? <div className="ap-activity-empty"><Icon name="clock" /><strong>A fresh workspace</strong><p>Registered and blocked shops will appear here as you make changes.</p></div>
              : <ol>{activity.map((entry) => <li key={entry.id}>
                <span className={`ap-event-icon ${entry.action === "block" ? "danger" : ""}`}><Icon name={entry.action === "register" ? "plus" : "block"} /></span>
                <div><strong>Shop {entry.action === "register" ? "registered" : "blocked"}</strong>
                  <code translate="no">{entry.address}</code>
                  <time dateTime={entry.at.toISOString()}>{entry.at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time>
                  <button type="button" className="ap-text-button" disabled={Boolean(pending)} onClick={() => { editAddress(entry.address); perform("check", entry.address); }}>Check this shop <Icon name="arrow" /></button>
                </div>
              </li>)}</ol>}
            <p className="ap-session-note">Last 5 changes · clears when you leave this page. Not a complete audit history.</p>
          </div>
          <div className="ap-policy"><span className="ap-small-label">ACCESS POLICY</span>
            <h3>Permission to issue.</h3><p>Registration controls who can create warranty records. Always verify the shop’s wallet before granting access.</p>
            <div><Icon name="info" /><p>{USE_DUMMY_DATA ? "Demo mode doesn’t verify administrator roles or enforce issuance permissions." : "The contract enforces administrator access. A connected wallet alone does not grant that role."}</p></div>
          </div>
        </aside>
      </div>
    </section>
  );
}

const styles = `
  .admin-page { --ap-ink:#182d25; --ap-muted:#596b62; --ap-line:#dfe6e0; color:var(--ap-ink); min-width:0; background:transparent; border:0; padding:12px 0 32px; border-radius:0; font-family:Arial,Helvetica,sans-serif; line-height:1.55; }
  .admin-page * { box-sizing:border-box; }
  .admin-page :is(h2,h3,p) { margin:0; }
  .admin-page button { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px; font:inherit; font-size:12px; font-weight:600; border-radius:8px; transition:background-color .15s,color .15s,border-color .15s; touch-action:manipulation; }
  .admin-page button:disabled { opacity:.5; cursor:not-allowed; }
  .admin-page :is(button,input):focus-visible { outline:3px solid #2872a3; outline-offset:3px; }
  .admin-page svg { flex:none; }
  .admin-page .ap-heading { display:flex; justify-content:space-between; align-items:flex-start; gap:20px; margin:4px 0 24px; }
  .admin-page .ap-eyebrow { display:flex; align-items:center; gap:8px; font-size:10px; font-weight:700; letter-spacing:1.5px; color:#52695b; margin-bottom:12px; }
  .admin-page h2 { font-size:32px; letter-spacing:-1px; line-height:1.2; text-wrap:balance; }
  .admin-page .ap-heading p { color:var(--ap-muted); font-size:14px; margin-top:10px; }
  .admin-page .ap-mode { display:inline-flex; align-items:center; gap:7px; padding:5px 10px; background:#fff; border:1px solid var(--ap-line); border-radius:20px; white-space:nowrap; font-size:11px; color:var(--ap-muted); margin-top:4px; }
  .admin-page .ap-mode>span { width:6px; height:6px; border-radius:50%; background:#9a6b24; }
  .admin-page .ap-context { display:flex; align-items:center; gap:10px; padding:11px 15px; border:1px solid #e1e6db; border-radius:8px; margin-bottom:20px; background:#eef2e8; color:#55644b; font-size:11px; }
  .admin-page .ap-context svg { width:16px; height:16px; }
  .admin-page .ap-layout { display:grid; grid-template-columns:minmax(0,1fr) 230px; gap:20px; align-items:start; }
  .admin-page .ap-main,.admin-page .ap-sidebar { min-width:0; }
  .admin-page .ap-card { border:1px solid var(--ap-line); background:#fff; border-radius:14px; box-shadow:0 2px 3px #183a2e04; }
  .admin-page .ap-lookup { padding:24px; }
  .admin-page .ap-card-heading { display:flex; align-items:center; gap:12px; margin-bottom:24px; }
  .admin-page .ap-icon-box { display:flex; align-items:center; justify-content:center; width:42px; height:42px; border:1px solid #dfe7db; border-radius:11px; background:#f2f6ee; color:#587447; flex:none; }
  .admin-page h3 { font-size:17px; letter-spacing:-.3px; }
  .admin-page .ap-card-heading p { font-size:11px; color:var(--ap-muted); margin-top:3px; }
  .admin-page label { display:block; font-size:12px; font-weight:700; margin-bottom:8px; }
  .admin-page input { width:100%; min-width:0; height:48px; padding:12px; border:1px solid #bbc9be; border-radius:8px; background:#fcfdfb; color:var(--ap-ink); font-size:16px; font-family:Consolas,monospace; }
  .admin-page input[aria-invalid=true] { border-color:#ac3a2f; }
  .admin-page .ap-field-hint { font-size:10px; color:var(--ap-muted); margin-top:8px; }
  .admin-page .ap-form-actions { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-top:18px; }
  .admin-page .ap-primary { color:#fff; background:#183a2e; border-color:#183a2e; padding:10px 15px; }
  .admin-page .ap-primary:hover:not(:disabled) { background:#28573f; border-color:#28573f; }
  .admin-page .ap-primary:disabled:hover { background:#183a2e; color:#fff; }
  .admin-page .ap-text-button { border:0; background:transparent; padding:4px 0; color:#3e654d; font-size:11px; min-height:36px; }
  .admin-page .ap-text-button:hover:not(:disabled) { color:#153c26; text-decoration:underline; text-underline-offset:3px; }
  .admin-page .ap-text-button svg { width:14px; height:14px; }
  .admin-page .ap-text-button:disabled:hover { background:transparent; color:#3e654d; }
  .admin-page .ap-awaiting { display:flex; align-items:center; flex-wrap:wrap; gap:7px; padding-top:18px; margin-top:18px; border-top:1px solid #edf0ea; font-size:11px; color:var(--ap-muted); }
  .admin-page .ap-awaiting>span:last-child { flex-basis:100%; font-size:10px; margin-left:13px; }
  .admin-page .ap-status-dot { height:6px; width:6px; background:#a1afa1; border-radius:50%; }
  .admin-page .ap-small-label { font-size:10px; letter-spacing:1.1px; font-weight:700; color:#596b62; }
  .admin-page .shop-result { border:1px solid #e0e6dc; background:#f8faf5; border-radius:10px; margin-top:22px; padding:16px; min-width:0; }
  .admin-page .shop-result.registered { border-color:#cbdfce; background:#f3f8f2; }
  .admin-page .ap-result-top { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:14px; }
  .admin-page .ap-status { display:inline-flex; align-items:center; gap:5px; font-size:9px; font-weight:700; letter-spacing:.6px; color:#5f6c60; background:#e9eee5; border-radius:4px; padding:4px 7px; }
  .admin-page .ap-status.registered { background:#e2f0e2; color:#28603f; }
  .admin-page .ap-status.pending,.admin-page .ap-status.unknown { background:#fcf0dc; color:#865a21; }
  .admin-page .ap-result-address-label { color:var(--ap-muted); font-size:10px; margin-bottom:5px; }
  .admin-page code { font-family:Consolas,monospace; overflow-wrap:anywhere; font-size:12px; }
  .admin-page .shop-result>code { display:block; }
  .admin-page .ap-status-explanation { font-size:11px; color:var(--ap-muted); margin-top:12px; }
  .admin-page .ap-result-difference { font-size:10px; color:#795b27; border-left:2px solid #c9ab70; padding-left:8px; margin-top:12px; }
  .admin-page .ap-success { display:flex; align-items:flex-start; gap:7px; color:#30613b; font-size:12px; margin-top:12px; }
  .admin-page .ap-success svg { width:16px; height:16px; }
  .admin-page .ap-progress { display:flex; align-items:center; gap:8px; color:var(--ap-muted); font-size:11px; margin-top:14px; }
  .admin-page .ap-result-tools { display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px 12px; padding-top:10px; margin-top:12px; border-top:1px solid #e0e8da; }
  .admin-page .ap-copy-row { min-width:0; }
  .admin-page .ap-muted { display:block; font-size:10px; color:var(--ap-muted); }
  .admin-page .ap-checked { font-size:10px; color:var(--ap-muted); margin-top:4px; }
  .admin-page .ap-permissions-label { display:flex; justify-content:space-between; gap:10px; margin:26px 0 10px; font-size:10px; color:var(--ap-muted); }
  .admin-page .ap-permissions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
  .admin-page .ap-permission { display:flex; flex-direction:column; padding:20px; }
  .admin-page .ap-permission-icon { color:#326345; background:#eef4eb; width:34px; height:34px; display:flex; align-items:center; justify-content:center; border-radius:9px; margin-bottom:13px; }
  .admin-page .ap-permission-icon.danger { color:#9b493c; background:#fcf0e9; }
  .admin-page .ap-permission h3 { font-size:15px; }
  .admin-page .ap-permission p { color:var(--ap-muted); font-size:11px; margin:8px 0 18px; flex:1; }
  .admin-page .ap-permission button { width:100%; justify-content:space-between; }
  .admin-page .ap-secondary { color:#2c5b40; border-color:#bfcfc1; background:#fff; }
  .admin-page .ap-secondary:hover:not(:disabled) { background:#edf5e9; border-color:#809c86; color:#193b25; }
  .admin-page .ap-secondary:disabled:hover { background:#fff; color:#2c5b40; }
  .admin-page .ap-danger { color:#9b493c; background:#fff; border-color:#dfc4bd; }
  .admin-page .ap-danger:hover:not(:disabled) { background:#fff1eb; border-color:#b77867; color:#862d1f; }
  .admin-page .ap-danger:disabled:hover { background:#fff; color:#9b493c; }
  .admin-page .ap-action-hint { font-size:10px; color:var(--ap-muted); margin-top:8px; }
  .admin-page .ap-confirm { display:flex; align-items:flex-start; gap:12px; padding:18px; border:1px solid #dfb4a9; border-radius:12px; background:#fff4ef; margin-top:14px; color:#793d2e; }
  .admin-page .ap-confirm>div { min-width:0; }
  .admin-page .ap-confirm h3 { font-size:15px; }
  .admin-page .ap-confirm p { font-size:12px; margin:7px 0; }
  .admin-page .ap-confirm code { display:block; font-size:11px; }
  .admin-page .ap-confirm>div>div { display:flex; flex-wrap:wrap; gap:10px; margin-top:15px; }
  .admin-page .ap-danger-filled { background:#9d3a28; border-color:#9d3a28; color:#fff; }
  .admin-page .ap-danger-filled:hover:not(:disabled) { background:#782a1e; border-color:#782a1e; }
  .admin-page .ap-activity { padding:20px; }
  .admin-page .ap-side-heading { display:flex; align-items:center; justify-content:space-between; gap:10px; }
  .admin-page .ap-side-heading h3 { font-size:14px; }
  .admin-page .ap-side-heading>span { font-size:10px; background:#f0f3eb; padding:2px 7px; border-radius:5px; color:#637259; font-variant-numeric:tabular-nums; }
  .admin-page .ap-side-caption { color:var(--ap-muted); font-size:10px; margin-top:7px; }
  .admin-page .ap-activity-empty { display:flex; flex-direction:column; align-items:center; text-align:center; color:var(--ap-muted); padding:28px 0; }
  .admin-page .ap-activity-empty>svg { color:#8a9c7d; margin-bottom:12px; }
  .admin-page .ap-activity-empty strong { font-size:12px; font-weight:600; }
  .admin-page .ap-activity-empty p { font-size:11px; margin-top:8px; }
  .admin-page .ap-session-note { border-top:1px solid #e7ece3; padding-top:12px; font-size:9px; color:var(--ap-muted); }
  .admin-page .ap-activity ol { list-style:none; margin:18px 0; padding:0; }
  .admin-page .ap-activity li { display:flex; gap:9px; margin:15px 0; }
  .admin-page .ap-event-icon { display:flex; align-items:center; justify-content:center; width:25px; height:25px; border-radius:50%; background:#edf4e9; color:#48703f; flex:none; }
  .admin-page .ap-event-icon.danger { color:#9b493c; background:#fcf0e9; }
  .admin-page .ap-event-icon svg { width:14px; height:14px; }
  .admin-page .ap-activity li>div { min-width:0; }
  .admin-page .ap-activity li strong { display:block; font-size:11px; font-weight:600; }
  .admin-page .ap-activity li code { display:block; font-size:9px; color:var(--ap-muted); margin-top:5px; }
  .admin-page .ap-activity li time { display:block; font-size:9px; color:#64745b; margin-top:4px; }
  .admin-page .ap-activity li button { font-size:10px; justify-content:flex-start; }
  .admin-page .ap-policy { padding:24px 20px; border:1px solid #e0e6d9; border-radius:14px; background:#edf1e8; margin-top:18px; }
  .admin-page .ap-policy h3 { font-size:19px; line-height:1.25; margin:12px 0; }
  .admin-page .ap-policy>p { font-size:12px; color:var(--ap-muted); }
  .admin-page .ap-policy>div { display:flex; gap:8px; border-top:1px solid #d5dfcc; margin-top:20px; padding-top:15px; color:#596b50; }
  .admin-page .ap-policy>div svg { width:15px; height:15px; margin-top:2px; }
  .admin-page .ap-policy>div p { font-size:10px; }
  .admin-page .ap-result-error { display:flex; align-items:flex-start; gap:8px; color:#963b2b; font-size:12px; margin-top:14px; }
  .admin-page .ap-result-error svg { width:16px; height:16px; }
  .admin-page .ap-input-error { color:#963b2b; font-size:12px; margin-top:10px; }
  .admin-page .ap-connect-note { color:#795b27; font-size:12px; margin-bottom:12px; }
  .admin-page .ap-field-hint,.admin-page .ap-side-caption,.admin-page .ap-session-note,.admin-page .ap-policy>div p { font-size:11px; }
  .admin-page .ap-permission p,.admin-page .ap-status-explanation,.admin-page .ap-activity-empty p { font-size:12px; }
  .admin-page .ap-activity li strong { font-size:12px; }
  .admin-page .ap-activity li code,.admin-page .ap-activity li time { font-size:11px; }
  .admin-page .ap-spinner { width:15px; height:15px; border:2px solid currentColor; border-right-color:transparent; border-radius:50%; flex:none; display:inline-block; animation:ap-spin .8s linear infinite; }
  .admin-page .ap-sr { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
  @keyframes ap-spin { to { transform:rotate(360deg); } }
  @media (prefers-reduced-motion:reduce) { .admin-page .ap-spinner { animation:none; } .admin-page button { transition:none; } }
  @media (max-width:760px) { .admin-page .ap-layout { grid-template-columns:1fr; } .admin-page .ap-sidebar { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); align-items:start; gap:16px; } .admin-page .ap-policy { margin-top:0; } }
  @media (max-width:520px) { .admin-page .ap-heading { flex-direction:column; gap:12px; } .admin-page h2 { font-size:28px; } .admin-page .ap-permissions,.admin-page .ap-sidebar { grid-template-columns:1fr; } .admin-page .ap-lookup { padding:18px; } .admin-page .ap-context { align-items:flex-start; } .admin-page .ap-context svg { margin-top:2px; } .admin-page .ap-form-actions { align-items:stretch; } .admin-page .ap-primary { width:100%; } .admin-page .ap-result-top { align-items:flex-start; } }
`;
