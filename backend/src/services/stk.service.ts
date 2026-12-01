import crypto from "node:crypto";
import { chargeMpesa, toPaystackPhone, PaystackError } from "./paystack.service.js";

/**
 * Which provider real money moves through. PAYMENT_PROVIDER=paystack sends a
 * real M-Pesa prompt through Paystack; anything else (the default, for local
 * development) is the stub, where no money moves and the client confirms the
 * payment itself with "Simulate M-Pesa confirmation". When Daraja is
 * approved it becomes a third value here, and nothing that calls
 * initiateStkPush has to change.
 */
export type PaymentProvider = "paystack" | "mpesa_stk";

export function activePaymentProvider(): PaymentProvider {
  return process.env.PAYMENT_PROVIDER === "paystack" ? "paystack" : "mpesa_stk";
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
