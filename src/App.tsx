import { useCallback, useEffect, useRef, useState } from "react";
import { WalletBridge } from "./bridge/WalletBridge";
import {
  createQuote,
  decryptUser,
  fetchOrders,
  fetchOrderStatus,
  fetchPackages,
  type Order,
  type StarsPackage,
} from "./api";

type Status =
  | { kind: "idle" }
  | { kind: "buying"; packageId: string }
  | { kind: "error"; message: string }
  | { kind: "cancelled" }
  | { kind: "bought"; orderId: string; state: string };

interface TrackedOrder {
  orderId: string;
  label: string;
  status: string; // DONE | PENDING | NOT_DONE
}

// A Telegram username: 4–32 chars of [A-Za-z0-9_], optional leading @.
function isValidUsername(u: string): boolean {
  return /^@?[A-Za-z0-9_]{4,32}$/.test(u.trim());
}

export function App() {
  const [bridge, setBridge] = useState<WalletBridge | null>(null);
  const [userId, setUserId] = useState<string>("");
  const [packages, setPackages] = useState<StarsPackage[]>([]);
  const [recipient, setRecipient] = useState<string>("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [tracked, setTracked] = useState<TrackedOrder[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [booting, setBooting] = useState(true);
  const pollRef = useRef<number | null>(null);

  const refreshOrders = useCallback(async (uid: string) => {
    try {
      setOrders(await fetchOrders(uid));
    } catch {
      /* best-effort */
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const b = await WalletBridge.init();
        setBridge(b);
        const trusted = await decryptUser(b.getContext().encUserId);
        setUserId(trusted);
        setPackages(await fetchPackages());
        await refreshOrders(trusted);
      } catch (err) {
        setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshOrders]);

  // Poll the service status for any PENDING order until it resolves.
  useEffect(() => {
    const hasPending = tracked.some((t) => t.status === "PENDING");
    if (!hasPending) {
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    if (pollRef.current) return;
    pollRef.current = window.setInterval(async () => {
      const updated = await Promise.all(
        tracked.map(async (t) => {
          if (t.status !== "PENDING") return t;
          const s = await fetchOrderStatus(t.orderId);
          return s ? { ...t, status: s.status } : t;
        }),
      );
      setTracked(updated);
      if (userId) refreshOrders(userId);
    }, 1500);
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [tracked, userId, refreshOrders]);

  const recipientOk = isValidUsername(recipient);

  const buy = async (pkg: StarsPackage) => {
    if (!bridge || !userId) return;
    if (!recipientOk) {
      setStatus({ kind: "error", message: "Enter a valid Telegram @username first" });
      return;
    }
    setStatus({ kind: "buying", packageId: pkg.id });
    try {
      const quote = await createQuote(userId, pkg.id, recipient.trim());
      const result = await bridge.pay(quote);
      if (result === null) {
        setStatus({ kind: "cancelled" });
        return;
      }
      const state = result.state ?? "unknown";
      setStatus({ kind: "bought", orderId: result.orderId, state });
      const label = `${pkg.label} → @${recipient.trim().replace(/^@/, "")}`;
      setTracked((prev) =>
        [
          { orderId: result.orderId, label, status: state === "ORDER_STATE_COMPLETED" ? "DONE" : "PENDING" },
          ...prev.filter((t) => t.orderId !== result.orderId),
        ].slice(0, 8),
      );
      await refreshOrders(userId);
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    }
  };

  if (booting) return <div className="center muted">Connecting to wallet…</div>;

  return (
    <div className="app">
      <header className="appbar">
        <span className="brand">⭐ Telegram Stars</span>
        {userId && <span className="muted">user: {userId.slice(0, 12)}…</span>}
      </header>

      <main className="content">
        {status.kind === "error" && <div className="error">{status.message}</div>}
        {status.kind === "cancelled" && <div className="muted">Payment cancelled.</div>}
        {status.kind === "bought" && (
          <div className="ok">
            Order {status.orderId.slice(0, 14)}… → {prettyState(status.state)}
          </div>
        )}

        <section className="card scenario-box">
          <label className="strong" htmlFor="recipient">Recipient</label>
          <input
            id="recipient"
            placeholder="@username"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <p className="muted small">
            {recipient.trim() === ""
              ? "Whose Telegram account gets the Stars."
              : recipientOk
                ? "Looks good."
                : "Enter a valid @username (4–32 letters, digits, underscore)."}
          </p>
        </section>

        <section>
          <h2>Buy Stars</h2>
          <p className="muted small">Paid in GRAM from your wallet.</p>
          <div className="catalog">
            {packages.map((p) => (
              <div key={p.id} className="card product">
                <div className="thumb">{p.emoji}</div>
                <div className="strong">{p.label}</div>
                <div className="mono muted">{p.price ? `${p.price} GRAM` : "—"}</div>
                <button
                  disabled={status.kind === "buying" || !recipientOk}
                  onClick={() => buy(p)}
                >
                  {status.kind === "buying" && status.packageId === p.id
                    ? "Paying…"
                    : p.price
                      ? `Buy · ${p.price}`
                      : "Buy"}
                </button>
              </div>
            ))}
          </div>
        </section>

        {tracked.length > 0 && (
          <section>
            <h2>Order tracker</h2>
            <div className="tracker">
              {tracked.map((t) => (
                <div key={t.orderId} className="card track-row">
                  <span className={`badge ${badgeClass(t.status)}`}>{t.status}</span>
                  <span className="strong">{t.label}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="toolbar">
            <h2>Your purchases ({orders.length})</h2>
            {userId && (
              <button className="ghost" onClick={() => refreshOrders(userId)}>Refresh</button>
            )}
          </div>
          {orders.length === 0 ? (
            <p className="muted">No purchases yet. Buy Stars above.</p>
          ) : (
            <ul className="orders">
              {orders.map((o) => (
                <li key={o.orderId} className="card orderrow">
                  <span className="strong">
                    {o.stars ? `${o.stars} ⭐` : "Stars"} {o.recipient ? `→ ${o.recipient}` : ""}
                  </span>
                  <span className="mono muted">{o.orderId.slice(0, 14)}…</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

function prettyState(state: string): string {
  return state.replace("ORDER_STATE_", "").toLowerCase();
}

function badgeClass(status: string): string {
  if (status === "DONE") return "ok";
  if (status === "NOT_DONE") return "bad";
  return "pending";
}
