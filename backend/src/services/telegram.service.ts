import crypto from "node:crypto";
import { supabase } from "../config/supabase.js";
import { FRONTEND_URL } from "./email.service.js";
import { saveVerifiedPhone } from "./phone.service.js";

// Telegram alerts through @KickoAppBot (decided 2026-12-04): free, so it's
// the stopgap for people push can't reach until SMS gets its paid KICKO
// sender ID. A bot can't message anyone first, so a person connects once:
// Kicko gives them t.me/<bot>?start=<one-time code>, they tap Start, and the
// bot's update tells us which Kicko account that Telegram chat belongs to.
//
// Updates reach us one of two ways:
//   - Production: Telegram calls POST /api/telegram/webhook (TELEGRAM_WEBHOOK_URL
//     + TELEGRAM_WEBHOOK_SECRET set), checked against the secret header.
//   - Local: TELEGRAM_POLL=true long-polls getUpdates. It never removes a
//     webhook, so running the backend locally can't break production; while
//     production has a webhook set, local polling just switches itself off.
//
// Like sendSms() and sendPush(), sending never throws.
//
// Two bots (decided 2026-12-04): "app" (@KickoAppBot) for players, "venue"
// for owners and managers (new bookings, today's games, check-in by code; see
// telegramVenue.ts). Each Kicko account links to the bot for its role; its
// telegram_links row says which, and everything sent to that account goes
// through that bot.

export type BotKey = "app" | "venue";
const TOKENS: Record<BotKey, string> = {
  app: process.env.TELEGRAM_BOT_TOKEN ?? "",
  venue: process.env.TELEGRAM_VENUE_BOT_TOKEN ?? "",
};
const CODE_TTL_MS = 15 * 60_000;

export const botConfigured = (bot: BotKey) => Boolean(TOKENS[bot]);
export const telegramConfigured = botConfigured("app");

/** Owners and managers use the venue bot; everyone else the player bot. */
export function botForRole(role: string): BotKey {
  return role === "owner" || role === "manager" ? "venue" : "app";
}

async function call<T = any>(method: string, body?: unknown, signal?: AbortSignal, bot: BotKey = "app"): Promise<{ ok: boolean; result?: T; error_code?: number; description?: string }> {
  const res = await fetch(`https://api.telegram.org/bot${TOKENS[bot]}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal,
  });
  return (await res.json()) as any;
}

const usernames: Partial<Record<BotKey, string>> = {};
async function username(bot: BotKey): Promise<string> {
  const known = usernames[bot];
  if (known) return known;
  const me = await call<{ username: string }>("getMe", undefined, undefined, bot);
  if (!me.ok || !me.result) throw new Error("Telegram bot unavailable");
  return (usernames[bot] = me.result.username);
}

/** The account's Telegram chat and which bot it's in, if connected (and that bot is set up here). */
export async function linkFor(userId: string): Promise<{ chatId: number; bot: BotKey } | null> {
  const { data } = await supabase.from("telegram_links").select("chat_id, bot").eq("user_id", userId).maybeSingle();
  if (!data || !botConfigured(data.bot as BotKey)) return null;
  return { chatId: Number(data.chat_id), bot: data.bot as BotKey };
}

/** 403 from Telegram: they blocked the bot or deleted the chat. Stop trying. */
async function dropChat(bot: BotKey, chatId: number) {
  await supabase.from("telegram_links").delete().eq("bot", bot).eq("chat_id", chatId);
}

/** Telegram only accepts public https links on buttons; locally the link goes in the text instead. */
function appUrl(link: string): string {
  return `${FRONTEND_URL.replace(/\/$/, "")}${link.startsWith("/") ? link : `/${link}`}`;
}
const buttonsAllowed = /^https:\/\//.test(FRONTEND_URL) && !/localhost|127\.0\.0\.1/.test(FRONTEND_URL);

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function sendToChat(chatId: number, text: string, link?: string, bot: BotKey = "app"): Promise<boolean> {
  const url = link ? appUrl(link) : null;
  const body: any = { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } };
  if (url && buttonsAllowed) body.reply_markup = { inline_keyboard: [[{ text: "Open in Kicko", url }]] };
  else if (url) body.text = `${text}\n\n${escapeHtml(url)}`;
  const r = await call("sendMessage", body, undefined, bot);
  if (!r.ok) {
    if (r.error_code === 403) await dropChat(bot, chatId);
    else console.error("sendTelegram error:", r.error_code, r.description);
    return false;
  }
  return true;
}

/** True when the user connected Telegram. The reminder job uses it to decide whether SMS is still needed. */
export async function hasTelegram(userId: string): Promise<boolean> {
  return (await linkFor(userId)) !== null;
}

/** Sends one alert to the user's Telegram, if connected. Returns whether it was delivered. Never throws. */
export async function sendTelegram(userId: string, msg: { title: string; body?: string; link?: string }): Promise<boolean> {
  try {
    const link = await linkFor(userId);
    if (!link) return false;
    const text = `<b>${escapeHtml(msg.title)}</b>${msg.body ? `\n${escapeHtml(msg.body)}` : ""}`;
    return await sendToChat(link.chatId, text, msg.link, link.bot);
  } catch (err) {
    console.error("sendTelegram error:", err);
    return false;
  }
}

// ── Action messages (buttons that do things) ─────────────────────────────
// Player-side actions from the chat (decided 2026-12-04): accept/decline
// invites, pay a share, "can't make it", rate the venue. A button either
// opens a link or carries `data` (max 64 bytes) that comes back as a
// callback_query, handled in telegramActions.ts as the linked account.

export type TelegramButton = { text: string; url: string } | { text: string; data: string } | { text: string; app: string };
export type TelegramRich = { text: string; buttons?: TelegramButton[][] };

/** HTML-escape text for action messages (they're sent with parse_mode HTML). */
export const tgEscape = escapeHtml;

function keyboard(buttons: TelegramButton[][] | undefined) {
  if (!buttons?.length) return undefined;
  const rows = buttons
    .map((row) =>
      row
        .map((b) => {
          if ("data" in b) return { text: b.text, callback_data: b.data };
          const url = "app" in b ? appUrl(b.app) : b.url;
          // Telegram refuses non-public links on buttons (local dev): drop the button.
          if (!/^https:\/\//.test(url) || ("app" in b && !buttonsAllowed)) return null;
          return { text: b.text, url };
        })
        .filter(Boolean),
    )
    .filter((row) => row.length);
  return rows.length ? { inline_keyboard: rows } : undefined;
}

/** Sends an action message to a chat. Never throws. */
export async function sendRichToChat(chatId: number, msg: TelegramRich, bot: BotKey = "app"): Promise<boolean> {
  try {
    const r = await call("sendMessage", { chat_id: chatId, text: msg.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: keyboard(msg.buttons) }, undefined, bot);
    if (!r.ok) {
      if (r.error_code === 403) await dropChat(bot, chatId);
      else console.error("sendTelegramRich error:", r.error_code, r.description);
      return false;
    }
    return true;
  } catch (err) {
    console.error("sendTelegramRich error:", err);
    return false;
  }
}

/** Sends an action message to the user's Telegram, if connected. Never throws. */
export async function sendTelegramRich(userId: string, msg: TelegramRich): Promise<boolean> {
  const link = await linkFor(userId);
  return link === null ? false : sendRichToChat(link.chatId, msg, link.bot);
}

/** Replaces a message's text and buttons (e.g. "✅ You're in" instead of the invite buttons). */
export async function editMessage(chatId: number, messageId: number, msg: TelegramRich, bot: BotKey = "app"): Promise<void> {
  await call("editMessageText", { chat_id: chatId, message_id: messageId, text: msg.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: keyboard(msg.buttons) ?? { inline_keyboard: [] } }, undefined, bot).catch(() => {});
}

/** Stops the button's loading spinner, optionally with a small toast. */
export async function answerCallback(id: string, toast?: string, bot: BotKey = "app"): Promise<void> {
  await call("answerCallbackQuery", { callback_query_id: id, ...(toast ? { text: toast } : {}) }, undefined, bot).catch(() => {});
}

/** A fresh t.me link that connects this Kicko account when its owner taps Start. */
export async function createLink(userId: string, bot: BotKey): Promise<string> {
  const code = crypto.randomBytes(12).toString("hex");
  await supabase.from("telegram_link_codes").delete().eq("user_id", userId);
  const { error } = await supabase.from("telegram_link_codes").insert({ code, user_id: userId, bot, expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString() });
  if (error) throw error;
  return `https://t.me/${await username(bot)}?start=${code}`;
}

export async function linkStatus(userId: string, bot: BotKey): Promise<{ connected: boolean; firstName: string | null; bot: string | null }> {
  // A link in the other bot (the account's role changed) doesn't count: connecting again moves it.
  const { data } = await supabase.from("telegram_links").select("first_name").eq("user_id", userId).eq("bot", bot).maybeSingle();
  const name = await username(bot).catch(() => null);
  return { connected: Boolean(data), firstName: data?.first_name ?? null, bot: name };
}

export async function unlink(userId: string): Promise<void> {
  const link = await linkFor(userId);
  await supabase.from("telegram_links").delete().eq("user_id", userId);
  if (link) await sendToChat(link.chatId, "Disconnected from Kicko. You won’t get alerts here any more. Connect again any time from Settings in Kicko.", undefined, link.bot);
}

const SHARE_BUTTON = "📱 Share my number";

/**
 * Settings → "Verify with Telegram": the bot shows a button that shares the
 * number on this Telegram account. Telegram itself vouches for that number,
 * so it's saved as verified (see handleContact). Returns false if this
 * account hasn't connected Telegram.
 */
export async function askForPhone(userId: string): Promise<boolean> {
  const link = await linkFor(userId);
  if (!link) return false;
  const r = await call("sendMessage", {
    chat_id: link.chatId,
    text:
      "To verify your number, tap <b>Share my number</b> below.\nTelegram will ask “Share your phone number?”. Tap <b>OK</b>.\n\n" +
      "Kicko only uses it to send your M-Pesa payment prompts. It's never shared, and <b>Kicko will never ask you for a code.</b>",
    parse_mode: "HTML",
    reply_markup: { keyboard: [[{ text: SHARE_BUTTON, request_contact: true }]], one_time_keyboard: true, resize_keyboard: true },
  }, undefined, link.bot);
  return r.ok;
}

async function handleContact(bot: BotKey, m: any): Promise<void> {
  const chatId = Number(m.chat.id);
  const done = (text: string) => call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: { remove_keyboard: true } }, undefined, bot);
  // Only their own number: a forwarded contact card has someone else's user_id (or none).
  if (m.contact.user_id !== m.from?.id) {
    await done("Please use the <b>Share my number</b> button, so it's your own number.");
    return;
  }
  const { data: link } = await supabase.from("telegram_links").select("user_id").eq("bot", bot).eq("chat_id", chatId).maybeSingle();
  if (!link) {
    await done("Connect your Kicko account first: in Kicko, go to Settings → Notifications → <b>Connect Telegram</b>.");
    return;
  }
  const result = await saveVerifiedPhone(link.user_id, String(m.contact.phone_number ?? ""), "telegram");
  const replies: Record<typeof result, string> = {
    verified: "✅ <b>Number verified.</b> It's saved to your Kicko account and will be filled in when you pay with M-Pesa.",
    taken: "That number is already on another Kicko account, so it wasn't saved. If it's yours, contact Kicko support.",
    invalid: "That doesn't look like a Kenyan mobile number (07… or 01…), so it wasn't saved.",
    manager: "Manager numbers are set by the venue owner, so this one wasn't changed.",
  };
  await done(replies[result]);
}

const VENUE_HELP =
  "This bot is for Kicko venue owners and managers: new bookings, today's games and check-in.\n\n<b>/today</b> · <b>/tomorrow</b>: the schedule\nType a <b>6-digit match code</b> to check players in\n\nTo connect: open Kicko → Settings → <b>Connect Telegram</b>.\nTo stop: send /stop.";

const HELP =
  "This bot sends your Kicko booking confirmations and game reminders.\n\nTo connect: open Kicko → Settings → Notifications → <b>Connect Telegram</b>.\nTo stop: send /stop.";

// Telegram's deliveries skip the shared per-IP limit (they all come from
// Telegram's own servers), so each chat gets its own: one person sending a
// flood of messages or taps only slows themselves, and can't use up the
// bot's sending allowance with replies.
const CHAT_WINDOW_MS = 60_000;
const CHAT_LIMIT = 20;
const chatHits = new Map<string, { start: number; count: number }>();

/** True if this chat sent more than CHAT_LIMIT updates in the last minute. */
export function chatOverLimit(bot: BotKey, chatId: unknown, now = Date.now()): boolean {
  if (chatId == null) return false;
  if (chatHits.size > 10_000) for (const [k, v] of chatHits) if (now - v.start >= CHAT_WINDOW_MS) chatHits.delete(k);
  const key = `${bot}:${chatId}`;
  const hit = chatHits.get(key);
  if (!hit || now - hit.start >= CHAT_WINDOW_MS) {
    chatHits.set(key, { start: now, count: 1 });
    return false;
  }
  hit.count++;
  if (hit.count === CHAT_LIMIT + 1) console.warn(`[telegram${bot === "venue" ? ":venue" : ""}] chat ${chatId} sent over ${CHAT_LIMIT} updates in a minute; ignoring until it slows down`);
  return hit.count > CHAT_LIMIT;
}

/** Handles one update from Telegram (webhook or polling). Only private chats with the bot matter. */
export async function handleUpdate(update: any, bot: BotKey = "app"): Promise<void> {
  if (chatOverLimit(bot, update?.message?.chat?.id ?? update?.callback_query?.message?.chat?.id ?? update?.callback_query?.from?.id)) return;
  // Button taps and free-text replies are player actions: telegramActions.ts
  // (loaded lazily, it pulls in the booking/session controllers).
  // One line per update (no message text, no names): enough to trace a tap that went nowhere.
  console.log(`[telegram${bot === "venue" ? ":venue" : ""}] update ${update?.update_id}: ${update?.callback_query ? `tap ${String(update.callback_query.data ?? "").split(":").slice(0, 2).join(":")}` : update?.message?.contact ? "contact" : update?.message?.text?.startsWith("/") ? update.message.text.split(" ")[0] : update?.message ? "text" : "other"}`);
  if (update?.callback_query) {
    if (bot === "venue") return (await import("./telegramVenue.js")).handleVenueCallback(update.callback_query);
    const { handleCallback } = await import("./telegramActions.js");
    return handleCallback(update.callback_query);
  }
  const m = update?.message;
  if (!m || m.chat?.type !== "private") return;
  if (m.contact) return handleContact(bot, m);
  if (typeof m.text !== "string") return;
  if (bot === "venue") {
    // /today, /tomorrow, a typed match code… (/start and /stop are handled below, same as the player bot).
    if (await (await import("./telegramVenue.js")).handleVenueMessage(Number(m.chat.id), m.text)) return;
  } else if (!m.text.startsWith("/")) {
    const { handleText } = await import("./telegramActions.js");
    if (await handleText(Number(m.chat.id), m.text)) return;
  }
  const chatId = Number(m.chat.id);
  const firstName = typeof m.from?.first_name === "string" ? m.from.first_name.slice(0, 64) : null;
  const [command, arg] = m.text.trim().split(/\s+/, 2);

  if (command === "/start" && arg && /^[a-f0-9]{24}$/.test(arg)) {
    const { data: code } = await supabase.from("telegram_link_codes").select("user_id, expires_at, bot").eq("code", arg).maybeSingle();
    if (!code || code.bot !== bot || new Date(code.expires_at).getTime() < Date.now()) {
      await sendToChat(chatId, "That link has expired. In Kicko, go to Settings → Notifications and tap <b>Connect Telegram</b> again.", undefined, bot);
      return;
    }
    await supabase.from("telegram_link_codes").delete().eq("code", arg);
    // This chat moves to the account that just connected; that account's old chat (if any) is replaced.
    await supabase.from("telegram_links").delete().eq("bot", bot).eq("chat_id", chatId);
    await supabase.from("telegram_links").delete().eq("user_id", code.user_id);
    const { error } = await supabase.from("telegram_links").insert({ user_id: code.user_id, chat_id: chatId, first_name: firstName, bot });
    if (error) {
      console.error("telegram link error:", error);
      await sendToChat(chatId, "Something went wrong connecting your account. Please try again from Kicko.", undefined, bot);
      return;
    }
    const { data: user } = await supabase.from("users").select("name").eq("id", code.user_id).maybeSingle();
    const name = (user?.name ?? firstName ?? "").split(" ")[0];
    const what =
      bot === "venue"
        ? "New bookings, cancellations, payouts and reviews will come here, plus a heads-up before each game.\n\n<b>/today</b> and <b>/tomorrow</b> show the schedule. At the gate, just type the players' 6-digit match code here to check them in."
        : `Game invites, "time to pay", game-day reminders and ratings will come here with buttons, so you can answer and pay with M-Pesa right in this chat.`;
    await sendToChat(chatId, `✅ <b>You're connected${name ? `, ${escapeHtml(name)}` : ""}.</b>\n${what}\n\nSend /stop any time to turn this off.`, undefined, bot);
    return;
  }

  if (command === "/stop") {
    const { count } = await supabase.from("telegram_links").delete({ count: "exact" }).eq("bot", bot).eq("chat_id", chatId);
    await sendToChat(chatId, count ? "Stopped. You won’t get Kicko alerts here any more. Connect again any time from Settings in Kicko." : "You’re not connected to a Kicko account.", undefined, bot);
    return;
  }

  await sendToChat(chatId, bot === "venue" ? VENUE_HELP : HELP, undefined, bot);
}

/** Production: register the webhook with Telegram at startup. Local: long-poll, if TELEGRAM_POLL=true. */
export function startTelegram(): void {
  for (const bot of ["app", "venue"] as const) if (botConfigured(bot)) startBot(bot);
}

const COMMANDS: Record<BotKey, { command: string; description: string }[]> = {
  app: [{ command: "stop", description: "Stop Kicko alerts here" }],
  venue: [
    { command: "today", description: "Today's games" },
    { command: "tomorrow", description: "Tomorrow's games" },
    { command: "stop", description: "Stop Kicko alerts here" },
  ],
};

function startBot(bot: BotKey): void {
  // The venue bot's webhook sits next to the player bot's: …/webhook → …/venue-webhook.
  const base = process.env.TELEGRAM_WEBHOOK_URL ?? "";
  const webhookUrl = bot === "app" ? base : /\/webhook\/?$/.test(base) ? base.replace(/\/webhook\/?$/, "/venue-webhook") : "";
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const tag = bot === "venue" ? "[telegram:venue]" : "[telegram]";
  void call("setMyCommands", { commands: COMMANDS[bot] }, undefined, bot).catch(() => {});
  if (webhookUrl && secret) {
    call("setWebhook", { url: webhookUrl, secret_token: secret, allowed_updates: ["message", "callback_query"] }, undefined, bot)
      .then((r) => console.log(r.ok ? `${tag} webhook set` : `${tag} setWebhook failed: ${r.description}`))
      .catch((err) => console.error(`${tag} setWebhook error:`, err));
    return;
  }
  if (process.env.TELEGRAM_POLL === "true") void poll(bot);
}

async function poll(bot: BotKey): Promise<void> {
  let offset = 0;
  const tag = bot === "venue" ? "[telegram:venue]" : "[telegram]";
  console.log(`${tag} polling for updates (local)`);
  for (;;) {
    try {
      const r = await call<any[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] }, undefined, bot);
      if (!r.ok) {
        if (r.error_code === 409) {
          console.log(`${tag} a webhook is set (production is receiving updates); local polling is off`);
          return;
        }
        console.error(`${tag} getUpdates failed:`, r.description);
        await new Promise((res) => setTimeout(res, 5000));
        continue;
      }
      for (const u of r.result ?? []) {
        offset = u.update_id + 1;
        await handleUpdate(u, bot).catch((err) => console.error(`${tag} update error:`, err));
      }
    } catch (err) {
      // Flaky connections drop the long poll now and then (ECONNRESET): one short line, then retry.
      console.error(`${tag} polling error:`, (err as any)?.cause?.code ?? (err as Error)?.message ?? err);
      await new Promise((res) => setTimeout(res, 5000));
    }
  }
}

export { webhookSecretMatches } from "./telegramSecret.js";
