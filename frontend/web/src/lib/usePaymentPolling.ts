import { useEffect, useRef } from 'react';
import { ApiError } from '@kicko/shared';

const POLL_EVERY_MS = 4000;
const GIVE_UP_AFTER_MS = 3 * 60 * 1000;

/**
 * Waits for a real (Paystack) M-Pesa payment to finish. Every few seconds it
 * runs `check` — the screen's own confirm handler, which asks the backend
 * whether the payer has entered their PIN yet and, once they have, does
 * whatever the screen does on success. `check` returns 'pending' to keep
 * waiting; anything else (success, or an error it already showed) stops.
 *
 * Stub payments (local development) don't poll: those still use the
 * "Simulate M-Pesa confirmation" link.
 */
export function usePaymentPolling(
  payment: { id: string; provider?: string } | null | undefined,
  check: () => Promise<'pending' | void>,
  onTimeout?: () => void,
) {
  const checkRef = useRef(check);
  const timeoutRef = useRef(onTimeout);
  checkRef.current = check;
  timeoutRef.current = onTimeout;

  useEffect(() => {
    if (!payment || payment.provider !== 'paystack') return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();

    const tick = async () => {
      if (stopped) return;
      const outcome = await checkRef.current();
      if (stopped || outcome !== 'pending') return;
      if (Date.now() - started > GIVE_UP_AFTER_MS) {
        timeoutRef.current?.();
        return;
      }
      timer = setTimeout(tick, POLL_EVERY_MS);
    };

    timer = setTimeout(tick, POLL_EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [payment?.id, payment?.provider]);
}

export const isLivePayment = (payment: { provider?: string } | null | undefined) => payment?.provider === 'paystack';

/**
 * True when a failed check says nothing about the payment itself: no signal,
 * a busy or restarting server, or a rate limit. The payer may be typing
 * their PIN right now, so the screen keeps waiting instead of sending them
 * back to pay again. Stub payments don't poll, so their errors still show.
 */
export const shouldKeepWaiting = (payment: { provider?: string } | null | undefined, err: unknown) =>
  isLivePayment(payment) && err instanceof ApiError && (err.status === 0 || err.status === 429 || err.status >= 500);

export const PAYMENT_TIMEOUT_MESSAGE = "We haven't heard back from M-Pesa yet. If you paid, it will show up shortly; otherwise start the payment again.";
