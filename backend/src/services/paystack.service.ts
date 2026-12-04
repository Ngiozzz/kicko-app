import crypto from "node:crypto";

// Thin wrapper over the three Paystack calls Kicko needs: start an M-Pesa
// charge (STK prompt on the payer's phone), verify a transaction by its
// reference, and check a webhook's signature. Everything else (which row a
// payment belongs to, what it confirms) stays in payments.controller.ts so
// swapping Paystack for Daraja later only touches this file and stk.service.

const PAYSTACK_API = "https://api.paystack.co";

function secretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not set.");
  return key;
}

/** Paystack amounts are in the currency's subunit (cents for KES). */
export function toSubunits(amountKes: number): number {
  return Math.round(Number(amountKes) * 100);
}

/**
 * Normalises a Kenyan phone number to the +2547XXXXXXXX / +2541XXXXXXXX
 * form Paystack's M-Pesa channel expects. Accepts 07…, 01…, 7…, 2547…,
 * +2547…, with or without spaces/dashes. Returns null if it isn't one.
 */
export function toPaystackPhone(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  let local: string | null = null;
  if (/^0[17]\d{8}$/.test(digits)) local = digits.slice(1);
  else if (/^[17]\d{8}$/.test(digits)) local = digits;
  else if (/^254[17]\d{8}$/.test(digits)) local = digits.slice(3);
  return local ? `+254${local}` : null;
}

export class PaystackError extends Error {}

async function paystackFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${PAYSTACK_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: unknown } | null;
  if (!res.ok || !body?.status) {
    throw new PaystackError(body?.message || `Paystack request failed (${res.status}).`);
  }
  return body.data as T;
}

export interface PaystackCharge {
  reference: string;
  status: string; // "pay_offline" | "pending" | "success" | "failed" | …
  display_text?: string;
  message?: string;
  gateway_response?: string;
}

export async function chargeMpesa(params: {
  email: string;
  phone: string;
  amountKes: number;
  reference: string;
  metadata?: Record<string, unknown>;
}): Promise<PaystackCharge> {
  return paystackFetch<PaystackCharge>("/charge", {
    method: "POST",
    body: JSON.stringify({
      email: params.email,
      amount: toSubunits(params.amountKes),
      currency: "KES",
      reference: params.reference,
      mobile_money: { phone: params.phone, provider: "mpesa" },
      metadata: params.metadata ?? {},
    }),
  });
}

export interface PaystackTransaction {
  reference: string;
  status: string; // "success" | "failed" | "abandoned" | "ongoing" | "pending" | "processing" | "reversed"
  amount: number; // subunits
  currency: string;
  gateway_response?: string;
  // For M-Pesa: the payer's M-Pesa confirmation code (e.g. UL1EM4OO93).
  receipt_number?: string | null;
}

export async function verifyTransaction(reference: string): Promise<PaystackTransaction> {
  return paystackFetch<PaystackTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

/** Paystack signs each webhook with HMAC-SHA512 of the raw body, keyed by the secret key. */
export function isValidWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = crypto.createHmac("sha512", secretKey()).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── Transfers (venue payouts) ────────────────────────────────────────────
// Paid out of the Paystack balance, so the balance must hold enough (see
// jobs/resolvePayouts.ts for what happens when it doesn't).

export type PayoutDestination = { type: "phone" | "paybill" | "till"; number: string; accountRef: string | null; name: string };

/** Creates (or, for the same details, re-returns) a transfer recipient. */
export async function createTransferRecipient(dest: PayoutDestination): Promise<string> {
  const digits = dest.number.replace(/[^\d]/g, "");
  const body =
    dest.type === "phone"
      ? { type: "mobile_money", bank_code: "MPESA", account_number: `0${digits.slice(-9)}` }
      : dest.type === "till"
        ? { type: "mobile_money_business", bank_code: "MPTILL", account_number: digits }
        : { type: "mobile_money_business", bank_code: "MPPAYBILL", account_number: digits, account_reference: dest.accountRef ?? undefined };
  const data = await paystackFetch<{ recipient_code: string }>("/transferrecipient", {
    method: "POST",
    body: JSON.stringify({ ...body, name: dest.name.slice(0, 100), currency: "KES" }),
  });
  return data.recipient_code;
}

export interface PaystackTransfer {
  reference: string;
  transfer_code?: string;
  status: string; // "pending" | "success" | "failed" | "reversed" | "otp" | "received" | "queued" | "abandoned"
  amount?: number;
  reason?: string;
  failures?: unknown;
}

/** Sends from the Paystack balance. The reference makes it idempotent: Paystack refuses a second transfer with the same one. */
export async function initiateTransfer(params: { recipientCode: string; amountKes: number; reference: string; reason: string }): Promise<PaystackTransfer> {
  return paystackFetch<PaystackTransfer>("/transfer", {
    method: "POST",
    body: JSON.stringify({
      source: "balance",
      amount: toSubunits(params.amountKes),
      currency: "KES",
      recipient: params.recipientCode,
      reference: params.reference,
      reason: params.reason.slice(0, 100),
    }),
  });
}

export async function verifyTransfer(reference: string): Promise<PaystackTransfer> {
  return paystackFetch<PaystackTransfer>(`/transfer/verify/${encodeURIComponent(reference)}`);
}

// ── Refunds ──────────────────────────────────────────────────────────────
// Sent back to the payer through the channel they paid with (M-Pesa).
// Paystack takes the money from the balance / upcoming settlements.

export interface PaystackRefund {
  id: number;
  status: string; // "pending" | "processing" | "processed" | "failed" | "needs-attention"
  amount: number; // subunits
  transaction?: { reference?: string } | number;
  message?: string;
}

export async function createRefund(params: { transactionReference: string; amountKes: number; note: string }): Promise<PaystackRefund> {
  return paystackFetch<PaystackRefund>("/refund", {
    method: "POST",
    body: JSON.stringify({
      transaction: params.transactionReference,
      amount: toSubunits(params.amountKes),
      currency: "KES",
      customer_note: params.note.slice(0, 100),
      merchant_note: params.note.slice(0, 100),
    }),
  });
}

export async function fetchRefund(id: string): Promise<PaystackRefund> {
  return paystackFetch<PaystackRefund>(`/refund/${encodeURIComponent(id)}`);
}
