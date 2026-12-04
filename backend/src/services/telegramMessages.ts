import { tgEscape as esc, type TelegramButton, type TelegramRich } from "./telegram.service.js";

// The bot's action messages (buttons handled in telegramActions.ts). Kept
// apart from the handlers so controllers and jobs can build these messages
// without importing the handlers (which import the controllers).

/** "Sat 6 Dec, 19:00", Kenya time. */
export function when(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("en-KE", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hour12: false });
  return `${day}, ${time}`;
}
/** Exact, as M-Pesa will charge it: "KES 400" or "KES 400.50". */
export const kes = (n: number) => `KES ${Number(n).toLocaleString("en-KE", { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const maskPhone = (p: string) => {
  const d = p.replace(/\D/g, "");
  const local = d.startsWith("254") ? `0${d.slice(3)}` : d;
  return local.length >= 10 ? `${local.slice(0, 4)} ••• ${local.slice(-3)}` : p;
};

export function sessionInvite(params: { sessionId: string; title: string; venueName: string; startAt: string }): TelegramRich {
  return {
    text: `⚽ <b>${esc(params.title)}</b>\n${esc(params.venueName)} · ${esc(when(params.startAt))}`,
    buttons: [
      [
        { text: "✅ I'm in", data: `s:a:${params.sessionId}` },
        { text: "❌ Can't make it", data: `s:d:${params.sessionId}` },
      ],
      [{ text: "Open in Kicko", app: `/player/sessions/${params.sessionId}` }],
    ],
  };
}

export function splitInvite(params: { bookingId: string; inviterName: string; venueName: string; startAt: string; share: number }): TelegramRich {
  return {
    text: `⚽ <b>${esc(params.inviterName)} invited you to split a booking</b>\n${esc(params.venueName)} · ${esc(when(params.startAt))}\nYour share: <b>${kes(params.share)}</b>`,
    buttons: [
      [
        { text: "✅ I'm in", data: `b:a:${params.bookingId}` },
        { text: "❌ Can't make it", data: `b:d:${params.bookingId}` },
      ],
      [{ text: "Open in Kicko", app: `/player/bookings/${params.bookingId}` }],
    ],
  };
}

export function payNow(params: { kind: "s" | "t" | "b"; id: string; venueName: string; startAt: string; amount: number; deadline?: string | null; heading?: string }): TelegramRich {
  const link = params.kind === "b" ? `/player/bookings/${params.id}` : `/player/sessions/${params.id}`;
  const by = params.deadline ? `\nPay by ${esc(when(params.deadline))}, or the spot may go.` : "";
  return {
    text: `💳 <b>${esc(params.heading ?? "Time to pay for your game")}</b>\n${esc(params.venueName)} · ${esc(when(params.startAt))}\nYour share: <b>${kes(params.amount)}</b>${by}`,
    buttons: [[{ text: `💳 Pay ${kes(params.amount)} with M-Pesa`, data: `p:${params.kind}:${params.id}` }], [{ text: "Open in Kicko", app: link }]],
  };
}

export function gameDay(params: { venueName: string; time: string; note?: string | null; directionsUrl: string; cantMakeIt?: { kind: "s" | "b"; id: string } | null; link: string }): TelegramRich {
  const note = params.note?.trim() ? `\n\n📍 <b>How to find it:</b> ${esc(params.note.trim())}` : "";
  const row: TelegramButton[] = [{ text: "📍 Directions", url: params.directionsUrl }];
  if (params.cantMakeIt) row.push({ text: "Can't make it", data: `c:${params.cantMakeIt.kind}:${params.cantMakeIt.id}` });
  return {
    text: `⏰ <b>Kick-off at ${esc(params.time)}</b>\n${esc(params.venueName)}${note}`,
    buttons: [row, [{ text: "Open in Kicko", app: params.link }]],
  };
}

export function matchCode(params: { venueName: string; startAt: string; code: string; link: string }): TelegramRich {
  return {
    text: `🔑 <b>Your match code: <code>${esc(params.code)}</code></b>\n${esc(params.venueName)} · ${esc(when(params.startAt))}\n\nShow it to the venue staff when you arrive. Don't share it before then.`,
    buttons: [[{ text: "Open in Kicko", app: params.link }]],
  };
}

export function rateGame(params: { bookingId: string; venueName: string }): TelegramRich {
  return {
    text: `⭐ <b>How was ${esc(params.venueName)}?</b>\nOne tap helps other players pick a good pitch.`,
    buttons: [[1, 2, 3, 4, 5].map((n) => ({ text: `${n}⭐`, data: `r:${params.bookingId}:${n}` }))],
  };
}

