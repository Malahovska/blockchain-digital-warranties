
// OWNER: Person 2 - Buyer page

import { useEffect, useState } from "react";
import { isAddress, ZeroAddress } from "ethers";
import { getMyWarranties, transferWarranty } from "../api.js";

export default function BuyerPage({ account }) {
  // Reset the page when the connected account changes.
  return <BuyerWarranties key={account} account={account} />;
}

function BuyerWarranties({ account }) {
  const [warranties, setWarranties] = useState([]);
  const [newOwners, setNewOwners] = useState({});
  const [loading, setLoading] = useState(true);
  const [transferring, setTransferring] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);

  // Load all warranties owned by the connected buyer.
  useEffect(() => {
    let active = true;

    async function loadWarranties() {
      setLoading(true);
      setLoadError("");

      try {
        const data = await getMyWarranties(account);

        if (active) {
          setWarranties(data);
        }
      } catch (e) {
        if (active) {
          setLoadError(
            "Failed to load warranties: " + e.message
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    if (account) {
      loadWarranties();
    } else {
      setLoading(false);
    }

    return () => {
      active = false;
    };
  }, [account, reload]);

  // Store the recipient address for each warranty separately.
  function handleAddressChange(tokenId, address) {
    setNewOwners((previous) => ({
      ...previous,
      [tokenId]: address
    }));
  }

  // Transfer a warranty to another wallet.
  async function handleTransfer(event, tokenId) {
    event.preventDefault();

    if (transferring !== null || !account) {
      return;
    }

    setError("");
    setSuccess("");
    setLoadError("");

    const newOwner = (newOwners[tokenId] || "").trim();

    // Check whether the wallet address was entered.
    if (!newOwner) {
      setError("Please enter the new owner's wallet address.");
      return;
    }

    // Prevent transferring a warranty to the current owner.
    if (newOwner.toLowerCase() === account.toLowerCase()) {
      setError(
        "The new owner must be different from the current owner."
      );
      return;
    }

    // Check whether the recipient has a valid Ethereum address.
    if (!isAddress(newOwner)) {
      setError("Please enter a valid Ethereum wallet address.");
      return;
    }

    // Prevent transfers to the zero address.
    if (newOwner.toLowerCase() === ZeroAddress.toLowerCase()) {
      setError("The zero address cannot receive a warranty.");
      return;
    }

    setTransferring(tokenId);

    try {
      // Transfer the selected warranty using the shared API.
      await transferWarranty(account, newOwner, tokenId);

      setSuccess("Warranty successfully transferred.");

      // Clear the recipient address for the transferred warranty.
      setNewOwners((previous) => ({
        ...previous,
        [tokenId]: ""
      }));

      // Remove the transferred warranty from the current list.
      setWarranties((previous) =>
        previous.filter((warranty) => warranty.tokenId !== tokenId)
      );

      // Retrieve the updated warranty list.
      try {
        const updatedWarranties = await getMyWarranties(account);
        setWarranties(updatedWarranties);
      } catch (e) {
        setLoadError(
          "The transfer succeeded, but the warranty list could not be refreshed."
        );
      }
    } catch (e) {
      setError(
        "Transfer failed: " +
          (e.shortMessage || e.message || "Unknown error.")
      );
    } finally {
      setTransferring(null);
    }
  }

  // Shorten wallet addresses to make the table easier to read.
  function shortAddress(address) {
    if (!address) {
      return "-";
    }

    return address.slice(0, 8) + "..." + address.slice(-4);
  }

  // Shared styling for the table cells.
  const cellStyle = {
    padding: "12px 10px",
    borderBottom: "1px solid #e2e4e0",
    textAlign: "left",
    verticalAlign: "middle"
  };

  const headerStyle = {
    ...cellStyle,
    backgroundColor: "#f1f3f0",
    fontWeight: "bold"
  };

  // Display a message if the wallet is not connected.
  if (!account) {
    return (
      <section>
        <h2>My warranties</h2>
        <p>Connect your wallet to view your warranties.</p>
      </section>
    );
  }

  return (
    <section>
      <h2>My warranties</h2>

      <p>
        View your warranties and transfer them to a new owner.
      </p>

      {/* Error message */}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {/* Success message */}
      {success && (
        <p
          role="status"
          style={{
            color: "#21834e",
            backgroundColor: "#edf7ef",
            padding: "12px",
            borderRadius: "6px"
          }}
        >
          {success}
        </p>
      )}

      {/* Warranty loading error */}
      {loadError && (
        <div>
          <p className="error" role="alert">
            {loadError}
          </p>

          <button
            type="button"
            onClick={() => setReload((previous) => previous + 1)}
            disabled={loading || transferring !== null}
          >
            Reload warranties
          </button>
        </div>
      )}

      {/* Loading indicator */}
      {loading ? (
        <p>Loading warranties...</p>
      ) : loadError ? (
        <p>Reload the warranty list to continue.</p>
      ) : warranties.length === 0 ? (
        /* Empty warranty list */
        <p>No warranties found.</p>
      ) : (
        <>
          {/* Warranty table */}
          <div
            style={{
              overflowX: "auto",
              marginTop: "20px"
            }}
          >
            <table
              style={{
                width: "100%",
                minWidth: "680px",
                borderCollapse: "collapse",
                fontSize: "14px"
              }}
            >
              <thead>
                <tr>
                  <th scope="col" style={headerStyle}>
                    Product
                  </th>

                  <th scope="col" style={headerStyle}>
                    Issuing shop
                  </th>

                  <th scope="col" style={headerStyle}>
                    End date
                  </th>

                  <th scope="col" style={headerStyle}>
                    Status
                  </th>

                  <th scope="col" style={headerStyle}>
                    Transfer
                  </th>
                </tr>
              </thead>

              <tbody>
                {warranties.map((warranty) => (
                  <tr key={warranty.tokenId}>
                    {/* Product name */}
                    <td style={cellStyle}>
                      <strong>{warranty.productName}</strong>

                      <div
                        style={{
                          color: "#666",
                          fontSize: "12px",
                          marginTop: "4px"
                        }}
                      >
                        Token #{warranty.tokenId}
                      </div>
                    </td>

                    {/* Issuing shop */}
                    <td
                      style={cellStyle}
                      title={warranty.issuer}
                    >
                      {shortAddress(warranty.issuer)}
                    </td>

                    {/* Warranty expiration date */}
                    <td style={cellStyle}>
                      {warranty.endDate.toLocaleDateString("en-GB")}
                    </td>

                    {/* Warranty status */}
                    <td style={cellStyle}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "4px 8px",
                          borderRadius: "12px",
                          fontWeight: "bold",
                          fontSize: "12px",
                          color: warranty.valid
                            ? "#21834e"
                            : "#b3261e",
                          backgroundColor: warranty.valid
                            ? "#e8f5e9"
                            : "#fce8e6"
                        }}
                      >
                        {warranty.valid ? "Valid" : "Expired"}
                      </span>
                    </td>

                    {/* Transfer form */}
                    <td style={cellStyle}>
                      <form
                        onSubmit={(event) =>
                          handleTransfer(event, warranty.tokenId)
                        }
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-start",
                          gap: "8px"
                        }}
                      >
                        <input
                          type="text"
                          aria-label={
                            "New owner for " + warranty.productName
                          }
                          placeholder="New owner: 0x..."
                          value={newOwners[warranty.tokenId] || ""}
                          onChange={(event) =>
                            handleAddressChange(
                              warranty.tokenId,
                              event.target.value
                            )
                          }
                          disabled={transferring !== null}
                          autoComplete="off"
                          spellCheck={false}
                          style={{
                            width: "190px",
                            boxSizing: "border-box"
                          }}
                        />

                        <button
                          type="submit"
                          disabled={transferring !== null}
                          style={{
                            opacity:
                              transferring !== null ? 0.6 : 1,
                            cursor:
                              transferring !== null
                                ? "not-allowed"
                                : "pointer"
                          }}
                        >
                          {transferring === warranty.tokenId
                            ? "Transferring..."
                            : "Transfer"}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Total number of warranties */}
          <p
            style={{
              marginTop: "16px",
              color: "#666",
              fontSize: "14px"
            }}
          >
            Total warranties: {warranties.length}
          </p>
        </>
      )}
    </section>
  );
}