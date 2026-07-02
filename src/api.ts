// Calls to the telegram-stars-service backend (via the /service proxy): get the
// Stars packages with live GRAM prices, request a signed quote for a package +
// recipient, and list past purchases.
import type { Quote } from "./bridge/WalletBridge";

const SERVICE_BASE = "/service";

// decryptUser sends the shell's sealed user id to our backend, which opens it
// with the service private key and returns the trusted user id.
export async function decryptUser(encUserId: string): Promise<string> {
  const res = await fetch(`${SERVICE_BASE}/decrypt-user`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ encUserId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `decrypt failed: ${res.status}`);
  return (data as { userId: string }).userId;
}

export interface StarsPackage {
  id: string;
  stars: number;
  emoji: string;
  label: string;
  price?: string; // GRAM, may be absent if pricing was unavailable
  currencyId: number;
}

// Packages come with a live GRAM price each (priced by the provider).
export async function fetchPackages(): Promise<StarsPackage[]> {
  const res = await fetch(`${SERVICE_BASE}/packages`);
  if (!res.ok) throw new Error(`packages failed: ${res.status}`);
  const data = await res.json();
  return (data.packages as StarsPackage[]) ?? [];
}

export async function createQuote(userId: string, packageId: string, recipient: string): Promise<Quote> {
  const res = await fetch(`${SERVICE_BASE}/quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, packageId, recipient }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `quote failed: ${res.status}`);
  return data.quote as Quote;
}

export interface DeliveryStatus {
  status: string;
  externalRef?: string;
}

export async function fetchOrderStatus(orderId: string): Promise<DeliveryStatus | null> {
  const res = await fetch(`${SERVICE_BASE}/status/${encodeURIComponent(orderId)}`);
  if (!res.ok) return null;
  return res.json();
}

export interface Order {
  orderId: string;
  recipient?: string;
  stars?: number;
  amount?: string;
  externalRef?: string;
  createdAt: number;
}

export async function fetchOrders(userId: string): Promise<Order[]> {
  const res = await fetch(`${SERVICE_BASE}/orders?userId=${encodeURIComponent(userId)}`);
  if (!res.ok) throw new Error(`orders failed: ${res.status}`);
  const data = await res.json();
  return (data.orders as Order[]) ?? [];
}
