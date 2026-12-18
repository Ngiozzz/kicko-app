import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { USER_COLUMNS } from "../middleware/auth.middleware.js";
import { respondToInvite, payMyShare, payTopUp } from "../controllers/sessions.controller.js";
import { respondToSplitBookingInvite, paySplitBookingShare } from "../controllers/bookings.controller.js";
import { confirmPayment } from "../controllers/payments.controller.js";
import { createReview } from "../controllers/reviews.controller.js";
import { notify } from "./notifications.service.js";
import { answerCallback, editMessage, sendRichToChat, tgEscape as esc, type TelegramButton } from "./telegram.service.js";
import { kes, maskPhone, when } from "./telegramMessages.js";

// Player actions from @KickoAppBot's buttons (decided 2026-12-04):
//   1. Invites:   ✅ I'm in / ❌ Can't make it, then 💳 Pay my share
//   2. Game day:  📍 Directions, Can't make it (tells the organiser)
//   3. After:     ⭐1–5 rating, optional comment typed in the chat
//
// Every button runs the SAME controller the app uses, as the Telegram
// account's linked Kicko user (runAs), so the bot can never do anything the
// app wouldn't allow: same checks, same phases, same M-Pesa flow.
//
// Callback data (Telegram allows 64 bytes):
//   s:a|d:<sessionId>      session invite accept / decline
//   b:a|d|x|k:<bookingId>  split invite accept / ask to decline / confirm decline / keep
//   p:s|t|b:<id>           pay session share / session top-up / split share
//   c:s|b:<id>             can't make it (session / split booking)
//   r:<bookingId>:<1-5>    rate the venue;  r:skip  no comment

type Result = { status: number; body: any };
export type Handler = (req: Request, res: Response) => unknown;

/** Runs an API handler as `userId`, exactly as if they'd tapped the button in the app. */
export async function runAs(userId: string, handler: Handler, input: { params?: Record<string, string>; body?: Record<string, unknown> }): Promise<Result> {
  const { data: user } = await supabase.from("users").select(USER_COLUMNS).eq("id", userId).maybeSingle();
  if (!user || (user as any).suspended) return { status: 403, body: { error: "This account can’t do that right now." } };
  const out: Result = { status: 200, body: null };
  const res: any = {
    locals: {},
    status(code: number) {
      out.status = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      return res;
    },
    send() {
      return res;
    },
    end() {
      return res;
    },
    setHeader() {},
  };
  const req: any = { user, params: input.params ?? {}, body: input.body ?? {}, query: {}, headers: {} };
  await handler(req, res);
  return out;
}

export const ok = (r: Result) => r.status >= 200 && r.status < 300;
export const errorOf = (r: Result) => (r.body?.error as string | undefined) ?? "That didn’t work. Please try again in Kicko.";


// ── Handling taps ──────────────────────────────────────────────────────────

type Tap = { id: string; chatId: number; messageId: number; text: string; data: string };

async function linkedUser(chatId: number): Promise<{ id: string; name: string; phone: string | null } | null> {
  const { data: link } = await supabase.from("telegram_links").select("user_id").eq("bot", "app").eq("chat_id", chatId).maybeSingle();
  if (!link) return null;
  const { data: user } = await supabase.from("users").select("id, name, phone").eq("id", link.user_id).maybeSingle();
  return user ?? null;
}

/** The tapped message, with its buttons swapped for a line saying what happened. */
async function settle(tap: Tap, line: string, buttons?: TelegramButton[][]) {
  await editMessage(tap.chatId, tap.messageId, { text: `${esc(tap.text)}\n\n${line}`, buttons });
}

// One M-Pesa prompt at a time per game: a double tap mustn't send two.
const paying = new Map<string, number>();
const PAY_LOCK_MS = 90_000;

// "Want to add a comment?" waits for the next text in that chat.
const awaitingComment = new Map<number, { reviewId: string; userId: string; until: number }>();

export async function handleCallback(cq: any): Promise<void> {
  const tap: Tap = { id: cq.id, chatId: Number(cq.message?.chat?.id), messageId: Number(cq.message?.message_id), text: String(cq.message?.text ?? ""), data: String(cq.data ?? "") };
  if (!tap.chatId || !tap.messageId) return answerCallback(tap.id);

  const user = await linkedUser(tap.chatId);
  if (!user) return answerCallback(tap.id, "Connect your Kicko account first: Settings → Notifications in Kicko.");

  const [kind, action, id, extra] = tap.data.split(":");
  try {
    if (kind === "s") return await sessionInviteTap(tap, user, action, id);
    if (kind === "b") return await splitInviteTap(tap, user, action, id);
    if (kind === "p") return await payTap(tap, user, action as "s" | "t" | "b", id);
    if (kind === "c") return await cantMakeItTap(tap, user, action as "s" | "b", id);
    if (kind === "r") return await rateTap(tap, user, action, id ?? extra);
    await answerCallback(tap.id);
  } catch (err) {
    console.error("telegram action error:", tap.data, err);
    await answerCallback(tap.id, "Something went wrong. Please try again in Kicko.");
  }
}

async function sessionInviteTap(tap: Tap, user: { id: string }, action: string, sessionId: string) {
  const accept = action === "a";
  const r = await runAs(user.id, respondToInvite as Handler, { params: { id: sessionId }, body: { accept } });
  if (!ok(r)) {
    await answerCallback(tap.id, errorOf(r));
    return settle(tap, `<i>${esc(errorOf(r))}</i>`, [[{ text: "Open in Kicko", app: `/player/sessions/${sessionId}` }]]);
  }
  await answerCallback(tap.id, accept ? "You're in ✅" : "Got it");
  // If that was the last answer, the game moves to paying and the Pay message follows on its own.
  await settle(
    tap,
    accept ? "✅ <b>You're in.</b> We'll message you here when it's time to pay." : "❌ You said you can't make it.",
    [[{ text: "Open in Kicko", app: `/player/sessions/${sessionId}` }]],
  );
}

async function splitInviteTap(tap: Tap, user: { id: string }, action: string, bookingId: string) {
  const open: TelegramButton[][] = [[{ text: "Open in Kicko", app: `/player/bookings/${bookingId}` }]];

  if (action === "d") {
    // Declining a split cancels the whole booking for everyone, so ask first.
    await answerCallback(tap.id);
    await sendRichToChat(tap.chatId, {
      text: "Are you sure? <b>Saying you can't make it cancels this booking for everyone</b>, and anyone who already paid gets refunded.",
      buttons: [
        [
          { text: "Yes, I can't make it", data: `b:x:${bookingId}` },
          { text: "Keep my spot", data: `b:k:${bookingId}` },
        ],
      ],
    });
    return;
  }
  if (action === "k") {
    await answerCallback(tap.id, "Kept");
    return settle(tap, "👍 Kept. Your invite is still open in the message above.");
  }

  const accept = action === "a";
  const r = await runAs(user.id, respondToSplitBookingInvite as Handler, { params: { id: bookingId }, body: { accept } });
  if (!ok(r)) {
    await answerCallback(tap.id, errorOf(r));
    return settle(tap, `<i>${esc(errorOf(r))}</i>`, open);
  }
  if (!accept) {
    await answerCallback(tap.id, "Done");
    return settle(tap, "❌ You can't make it. The booking was cancelled and the others were told.", open);
  }

  // Accepted: a split share can be paid straight away.
  const { data: me } = await supabase.from("booking_participants").select("share_amount").eq("booking_id", bookingId).eq("user_id", user.id).maybeSingle();
  await answerCallback(tap.id, "You're in ✅");
  await settle(tap, "✅ <b>You're in.</b> Pay your share to lock the booking:", [
    [{ text: `💳 Pay ${kes(me?.share_amount ?? 0)} with M-Pesa`, data: `p:b:${bookingId}` }],
    ...open,
  ]);
}

async function payTap(tap: Tap, user: { id: string; phone: string | null }, kind: "s" | "t" | "b", id: string) {
  const link = kind === "b" ? `/player/bookings/${id}` : `/player/sessions/${id}`;
  if (!user.phone) {
    await answerCallback(tap.id);
    return void sendRichToChat(tap.chatId, {
      text: "We need your M-Pesa number first. Add it in Kicko (Settings → Phone), or pay from the game page there.",
      buttons: [[{ text: "Open in Kicko", app: link }]],
    });
  }

  const lockKey = `${user.id}:${id}`;
  if ((paying.get(lockKey) ?? 0) > Date.now()) return answerCallback(tap.id, "The M-Pesa prompt is already on its way to your phone.");
  paying.set(lockKey, Date.now() + PAY_LOCK_MS);

  const handler = kind === "s" ? payMyShare : kind === "t" ? payTopUp : paySplitBookingShare;
  const r = await runAs(user.id, handler as Handler, { params: { id }, body: { phone_number: user.phone, save_phone: true } });
  if (!ok(r) || !r.body?.payment) {
    paying.delete(lockKey);
    await answerCallback(tap.id, errorOf(r));
    return settle(tap, `<i>${esc(errorOf(r))}</i>`, [[{ text: "Open in Kicko", app: link }]]);
  }

  const payment = r.body.payment;
  await answerCallback(tap.id, "Check your phone 📲");
  await settle(tap, `📲 <b>M-Pesa prompt sent to ${esc(maskPhone(user.phone))}.</b> Enter your PIN to pay ${kes(payment.amount)}.`);
  watchPayment(user.id, payment.id, tap, kind, id);
}

/**
 * Paystack's webhook normally settles the payment (and the ✅ message comes
 * from payments.controller.ts). This checks back too, the same way the app's
 * "waiting for your PIN" screen does, in case the webhook is slow or missing.
 */
function watchPayment(userId: string, paymentId: string, tap: Tap, kind: "s" | "t" | "b", id: string) {
  const delays = [20, 25, 30, 40, 60, 90].map((s) => s * 1000);
  let i = 0;
  const check = async () => {
    const r = await runAs(userId, confirmPayment as Handler, { params: { id: paymentId } }).catch(() => null);
    if (r && r.status === 202 && i < delays.length) {
      setTimeout(check, delays[i++]);
      return;
    }
    paying.delete(`${userId}:${id}`);
    if (r && !ok(r)) {
      await sendRichToChat(tap.chatId, {
        text: `⚠️ ${esc(errorOf(r))}`,
        buttons: [[{ text: "💳 Try again", data: `p:${kind}:${id}` }]],
      });
    }
  };
  setTimeout(check, delays[i++]);
}

async function cantMakeItTap(tap: Tap, user: { id: string; name: string }, kind: "s" | "b", id: string) {
  let organizerId: string | null = null;
  let venueName = "your game";
  let startAt: string | null = null;
  let endAt: string | null = null;
  let cancelled = false;
  let inGame = false;
  if (kind === "s") {
    const { data } = await supabase.from("match_sessions").select("organizer_id, start_at, end_at, phase, venue:venues(name)").eq("id", id).maybeSingle();
    organizerId = data?.organizer_id ?? null;
    venueName = (data as any)?.venue?.name ?? venueName;
    startAt = data?.start_at ?? null;
    endAt = data?.end_at ?? null;
    cancelled = data?.phase === "cancelled";
    const { data: me } = await supabase.from("session_participants").select("id").eq("session_id", id).eq("user_id", user.id).eq("status", "accepted").limit(1);
    inGame = Boolean(me?.length);
  } else {
    const { data: org } = await supabase.from("booking_participants").select("user_id").eq("booking_id", id).eq("is_organizer", true).maybeSingle();
    const { data: b } = await supabase.from("bookings").select("start_at, end_at, status, venue:venues(name)").eq("id", id).maybeSingle();
    organizerId = org?.user_id ?? null;
    venueName = (b as any)?.venue?.name ?? venueName;
    startAt = b?.start_at ?? null;
    endAt = b?.end_at ?? null;
    cancelled = b?.status === "cancelled";
    const { data: me } = await supabase.from("booking_participants").select("id").eq("booking_id", id).eq("user_id", user.id).eq("status", "accepted").limit(1);
    inGame = Boolean(me?.length);
  }
  if (!organizerId) return answerCallback(tap.id, "Couldn't find this game's organiser.");
  if (organizerId === user.id) return answerCallback(tap.id, "You're the organiser: cancel or change the game in Kicko.");
  // The button can outlive someone's place in the game (removed, left, or
  // this chat now connected to another account): only a player still in it
  // may tell the organiser, and only before the game is cancelled or over.
  if (!inGame) return answerCallback(tap.id, "You're not in this game any more.");
  if (cancelled) return answerCallback(tap.id, "This game was cancelled.");
  if (endAt && new Date(endAt).getTime() < Date.now()) return answerCallback(tap.id, "This game is over.");

  const link = kind === "s" ? `/player/sessions/${id}` : `/player/bookings/${id}`;
  const { data: organizer } = await supabase.from("users").select("name").eq("id", organizerId).maybeSingle();
  const whenText = startAt ? ` · ${when(startAt)}` : "";
  await notify({
    userId: organizerId,
    type: "player_cant_make_it",
    title: `${user.name} can't make it`,
    body: `${venueName}${whenText}`,
    link,
    telegram: { text: `🙋 <b>${esc(user.name)} can't make it</b>\n${esc(venueName)}${esc(whenText)}`, buttons: [[{ text: "Open the game", app: link }]] },
  });
  await answerCallback(tap.id, "Organiser told");
  await settle(tap, `🙋 We told ${esc((organizer?.name ?? "the organiser").split(" ")[0])} you can't make it.`);
}

async function rateTap(tap: Tap, user: { id: string }, bookingIdOrSkip: string, n: string) {
  if (bookingIdOrSkip === "skip") {
    awaitingComment.delete(tap.chatId);
    await answerCallback(tap.id);
    return settle(tap, "🙏 Thanks!");
  }
  const rating = Number(n);
  const { data: booking } = await supabase.from("bookings").select("venue_id").eq("id", bookingIdOrSkip).maybeSingle();
  if (!booking) return answerCallback(tap.id, "Couldn't find that game.");
  const r = await runAs(user.id, createReview as Handler, { params: { venueId: booking.venue_id }, body: { booking_id: bookingIdOrSkip, rating } });
  if (!ok(r)) {
    await answerCallback(tap.id, errorOf(r));
    return settle(tap, `<i>${esc(errorOf(r))}</i>`);
  }
  awaitingComment.set(tap.chatId, { reviewId: r.body.review.id, userId: user.id, until: Date.now() + 15 * 60_000 });
  await answerCallback(tap.id, "Thanks ⭐");
  await settle(tap, `🙏 <b>Thanks! You gave it ${"⭐".repeat(rating)}.</b>\nWant to add a comment? Just type it here.`, [[{ text: "No comment", data: "r:skip" }]]);
}

/** A typed message: the comment for a rating just given, if one is awaited. True if it was used. */
export async function handleText(chatId: number, text: string): Promise<boolean> {
  const waiting = awaitingComment.get(chatId);
  if (!waiting) return false;
  awaitingComment.delete(chatId);
  if (waiting.until < Date.now()) return false;
  const comment = text.trim().slice(0, 1000);
  const { error } = await supabase.from("reviews").update({ comment }).eq("id", waiting.reviewId).eq("player_id", waiting.userId);
  await sendRichToChat(chatId, { text: error ? "Couldn't save that comment. You can add it in Kicko." : "✅ Comment added. Thanks for helping other players!" });
  return true;
}
