import crypto from "node:crypto";
import { activePaymentProvider } from "./stk.service.js";
import { createTransferRecipient, initiateTransfer, PaystackError } from "./paystack.service.js";

/**
 * - success / failed: final, resolve the payout now.
 * - pending: sent, the provider confirms later (Paystack webhook, or
 *   jobs/resolvePayouts.ts verifying it) — leave the payout in flight.
 * - retry: nothing was sent (Paystack balance too low, provider down) —
 *   release the payout so the next run tries again.
 */
export interface B2CResult {
  providerReference: string;
  status: "success" | "failed" | "pending" | "retry";
  failureReason?: string;
}

/**
 * Whether venue payouts move real money. Real collections
 * (PAYMENT_PROVIDER=paystack) plus PAYSTACK_TRANSFERS_ENABLED=true send each
 * owner's share from the Paystack balance with Paystack Transfers. Real
 * collections WITHOUT transfers enabled send nothing: jobs/resolvePayouts.ts
 * leaves those payouts pending rather than pretending, for Kicko to pay by
 * hand. Neither set (local development): the stub below.
 */
export function payoutsSendRealMoney(): boolean {
  return activePaymentProvider() === "paystack" && process.env.PAYSTACK_TRANSFERS_ENABLED === "true";
}

/** Paystack transfer references: 16–50 chars of lowercase letters, digits, - or _. One per payout, so a retry can never pay twice. */
export const payoutReference = (payoutId: string) => `kickopayout_${payoutId.toLowerCase()}`;

const isBalanceError = (message: string) => /balance|insufficient/i.test(message);

export async function initiateB2CPayout(params: {
  payoutId: string;
  payoutType: "phone" | "paybill" | "till";
  payoutNumber: string;
  payoutAccountRef: string | null;
  recipientName: string;
  amount: number;
  occasion: string;
}): Promise<B2CResult> {
  if (payoutsSendRealMoney()) {
    const reference = payoutReference(params.payoutId);
    let recipientCode: string;
    try {
      recipientCode = await createTransferRecipient({
        type: params.payoutType,
        number: params.payoutNumber,
        accountRef: params.payoutAccountRef,
        name: params.recipientName,
      });
    } catch (err) {
      // Paystack rejected the payout details themselves (bad number, bad
      // till) — that's the owner's to fix, so fail it and tell them.
      if (err instanceof PaystackError) return { providerReference: reference, status: "failed", failureReason: `M-Pesa details were rejected: ${err.message}` };
      return { providerReference: reference, status: "retry", failureReason: "Could not reach Paystack." };
    }

    try {
      const transfer = await initiateTransfer({ recipientCode, amountKes: params.amount, reference, reason: params.occasion });
      if (transfer.status === "success") return { providerReference: reference, status: "success" };
      if (transfer.status === "failed" || transfer.status === "reversed") {
        return { providerReference: reference, status: "failed", failureReason: transfer.reason || "Paystack couldn't complete the transfer." };
      }
      return { providerReference: reference, status: "pending" }; // pending / queued / received / otp
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (isBalanceError(message)) return { providerReference: reference, status: "retry", failureReason: "Paystack balance too low to pay out." };
      // "Duplicate reference": an earlier attempt already went through — treat as in flight and let verification settle it.
      if (/duplicate|already/i.test(message)) return { providerReference: reference, status: "pending" };
      if (err instanceof PaystackError) return { providerReference: reference, status: "failed", failureReason: message };
      return { providerReference: reference, status: "retry", failureReason: "Could not reach Paystack." };
    }
  }

  // Stub (local development only — resolvePayouts.ts never calls this when
  // real money is collected but transfers are off).
  void params;
  return {
    providerReference: `B2C-STUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    status: "success",
  };
}
