import crypto from "node:crypto";
import { chargeMpesa, toPaystackPhone, PaystackError } from "./paystack.service.js";

/**
 * Which provider real money moves through. Paystack, which sends a real
 * M-Pesa prompt, unless PAYMENT_PROVIDER=stub asks for the local-development
 * stub, where no money moves and the client confirms the payment itself with
 * "Simulate M-Pesa confirmation". That would make bookings free, so the live
 * server ignores the setting, and a missing or misspelled one means Paystack.
 * When Daraja is approved it becomes a third value here, and nothing that
 * calls initiateStkPush has to change.
 */
export type PaymentProvider = "paystack" | "mpesa_stk";

export function activePaymentProvider(): PaymentProvider {
  const stub = process.env.PAYMENT_PROVIDER?.trim().toLowerCase() === "stub";
  return stub && !isLiveServer() ? "mpesa_stk" : "paystack";
}

/** Render sets RENDER=true on everything it runs. */
const isLiveServer = () => process.env.RENDER === "true" || process.env.NODE_ENV === "production";

/** Says at startup how payments will work, and what's wrong with the settings if anything is. */
export function logPaymentMode() {
  if (activePaymentProvider() === "mpesa_stk") return console.log("💳 Payments: test mode, no money moves (PAYMENT_PROVIDER=stub)");
  console.log("💳 Payments: real M-Pesa through Paystack");
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) console.error("PAYSTACK_SECRET_KEY is not set, so every payment will fail.");
  else if (isLiveServer() && key.startsWith("sk_test_")) console.error("PAYSTACK_SECRET_KEY is a Paystack test key, so bookings can be paid for without real money.");
  if (isLiveServer() && process.env.PAYMENT_PROVIDER !== "paystack") console.warn("PAYMENT_PROVIDER isn't 'paystack'. Using Paystack anyway, because this is the live server.");
}

export interface StkPushResult {
  provider: PaymentProvider;
  providerReference: string;
  status: "pending";
}

/** The payer-facing reason a payment couldn't start (bad number, provider down). */
export class StkPushError extends Error {}

export async function initiateStkPush(params: {
  phoneNumber: string;
  amount: number;
  accountReference: string;
  email?: string | null;
  payerId?: string;
}): Promise<StkPushResult> {
  const provider = activePaymentProvider();

  if (provider === "paystack") {
    const phone = toPaystackPhone(params.phoneNumber);
    if (!phone) throw new StkPushError("Enter a Safaricom number like 0712 345 678.");
    const reference = `KCK-${crypto.randomUUID()}`;
    // Paystack requires an email on every charge. Players who signed up by
    // phone may not have one, so fall back to an address on our own domain.
    const email = params.email || `payments+${phone.slice(1)}@kicko-app.co.ke`;
    try {
      const charge = await chargeMpesa({
        email,
        phone,
        amountKes: params.amount,
        reference,
        metadata: { account_reference: params.accountReference, payer_id: params.payerId ?? null },
      });
      if (charge.status === "failed") {
        throw new StkPushError(charge.gateway_response || charge.message || "M-Pesa declined the payment. Try again.");
      }
    } catch (err) {
      if (err instanceof StkPushError) throw err;
      console.error("Paystack charge failed:", err);
      throw new StkPushError(err instanceof PaystackError ? `Could not start M-Pesa payment: ${err.message}` : "Could not reach M-Pesa. Try again.");
    }
    return { provider, providerReference: reference, status: "pending" };
  }

  return {
    provider,
    providerReference: `STUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    status: "pending",
  };
}
