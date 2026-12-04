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

const TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "";
const API = `https://api.telegram.org/bot${TOKEN}`;
const CODE_TTL_MS = 15 * 60_000;

export const telegramConfigured = Boolean(TOKEN);

async function call<T = any>(method: string, body?: unknown, signal?: AbortSignal): Promise<{ ok: boolean; result?: T; error_code?: number; description?: string }> {
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal,
  });
  return (await res.json()) as any;
}

let botUsername: string | null = process.env.TELEGRAM_BOT_USERNAME ?? null;
async function username(): Promise<string> {
  if (botUsername) return botUsername;
  const me = await call<{ username: string }>("getMe");
  if (!me.ok || !me.result) throw new Error("Telegram bot unavailable");
  botUsername = me.result.username;
  return botUsername;
}

/** Telegram only accepts public https links on buttons; locally the link goes in the text instead. */
function appUrl(link: string): string {
  return `${FRONTEND_URL.replace(/\/$/, "")}${link.startsWith("/") ? link : `/${link}`}`;
}
const buttonsAllowed = /^https:\/\//.test(FRONTEND_URL) && !/localhost|127\.0\.0\.1/.test(FRONTEND_URL);

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function sendToChat(chatId: number, text: string, link?: string): Promise<boolean> {
  const url = link ? appUrl(link) : null;
  const body: any = { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } };
  if (url && buttonsAllowed) body.reply_markup = { inline_keyboard: [[{ text: "Open in Kicko", url }]] };
  else if (url) body.text = `${text}\n\n${escapeHtml(url)}`;
  const r = await call("sendMessage", body);
  if (!r.ok) {
    // 403: they blocked the bot or deleted the chat. Stop trying.
    if (r.error_code === 403) await supabase.from("telegram_links").delete().eq("chat_id", chatId);
    else console.error("sendTelegram error:", r.error_code, r.description);
    return false;
  }
  return true;
}

/** True when the user connected Telegram. The reminder job uses it to decide whether SMS is still needed. */
export async function hasTelegram(userId: string): Promise<boolean> {
  if (!telegramConfigured) return false;
  const { count } = await supabase.from("telegram_links").select("user_id", { count: "exact", head: true }).eq("user_id", userId);
  return (count ?? 0) > 0;
}

/** Sends one alert to the user's Telegram, if connected. Returns whether it was delivered. Never throws. */
export async function sendTelegram(userId: string, msg: { title: string; body?: string; link?: string }): Promise<boolean> {
  try {
    if (!telegramConfigured) return false;
    const { data } = await supabase.from("telegram_links").select("chat_id").eq("user_id", userId).maybeSingle();
    if (!data) return false;
    const text = `<b>${escapeHtml(msg.title)}</b>${msg.body ? `\n${escapeHtml(msg.body)}` : ""}`;
    return await sendToChat(Number(data.chat_id), text, msg.link);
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

export async function chatIdFor(userId: string): Promise<number | null> {
  if (!telegramConfigured) return null;
  const { data } = await supabase.from("telegram_links").select("chat_id").eq("user_id", userId).maybeSingle();
  return data ? Number(data.chat_id) : null;
}

/** Sends an action message to a chat. Never throws. */
export async function sendRichToChat(chatId: number, msg: TelegramRich): Promise<boolean> {
  try {
    const r = await call("sendMessage", { chat_id: chatId, text: msg.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: keyboard(msg.buttons) });
    if (!r.ok) {
      if (r.error_code === 403) await supabase.from("telegram_links").delete().eq("chat_id", chatId);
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
  const chatId = await chatIdFor(userId);
  return chatId === null ? false : sendRichToChat(chatId, msg);
}

/** Replaces a message's text and buttons (e.g. "✅ You're in" instead of the invite buttons). */
export async function editMessage(chatId: number, messageId: number, msg: TelegramRich): Promise<void> {
  await call("editMessageText", { chat_id: chatId, message_id: messageId, text: msg.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: keyboard(msg.buttons) ?? { inline_keyboard: [] } }).catch(() => {});
}

/** Stops the button's loading spinner, optionally with a small toast. */
export async function answerCallback(id: string, toast?: string): Promise<void> {
  await call("answerCallbackQuery", { callback_query_id: id, ...(toast ? { text: toast } : {}) }).catch(() => {});
}

/** A fresh t.me link that connects this Kicko account when its owner taps Start. */
export async function createLink(userId: string): Promise<string> {
  const code = crypto.randomBytes(12).toString("hex");
  await supabase.from("telegram_link_codes").delete().eq("user_id", userId);
  const { error } = await supabase.from("telegram_link_codes").insert({ code, user_id: userId, expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString() });
  if (error) throw error;
  return `https://t.me/${await username()}?start=${code}`;
}

export async function linkStatus(userId: string): Promise<{ connected: boolean; firstName: string | null; bot: string | null }> {
  const { data } = await supabase.from("telegram_links").select("first_name").eq("user_id", userId).maybeSingle();
  const bot = await username().catch(() => null);
  return { connected: Boolean(data), firstName: data?.first_name ?? null, bot };
}

export async function unlink(userId: string): Promise<void> {
  const { data } = await supabase.from("telegram_links").select("chat_id").eq("user_id", userId).maybeSingle();
  await supabase.from("telegram_links").delete().eq("user_id", userId);
  if (data) await sendToChat(Number(data.chat_id), "Disconnected from Kicko. You won’t get alerts here any more. Connect again any time from Settings in Kicko.");
}

const SHARE_BUTTON = "📱 Share my number";

/**
 * Settings → "Verify with Telegram": the bot shows a button that shares the
 * number on this Telegram account. Telegram itself vouches for that number,
 * so it's saved as verified (see handleContact). Returns false if this
 * account hasn't connected Telegram.
 */
export async function askForPhone(userId: string): Promise<boolean> {
  const { data } = await supabase.from("telegram_links").select("chat_id").eq("user_id", userId).maybeSingle();
  if (!data) return false;
  const r = await call("sendMessage", {
    chat_id: Number(data.chat_id),
    text:
      "To verify your number, tap <b>Share my number</b> below.\nTelegram will ask “Share your phone number?”. Tap <b>OK</b>.\n\n" +
      "Kicko only uses it to send your M-Pesa payment prompts. It's never shared, and <b>Kicko will never ask you for a code.</b>",
    parse_mode: "HTML",
    reply_markup: { keyboard: [[{ text: SHARE_BUTTON, request_contact: true }]], one_time_keyboard: true, resize_keyboard: true },
  });
  return r.ok;
}

async function handleContact(m: any): Promise<void> {
  const chatId = Number(m.chat.id);
  const done = (text: string) => call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", reply_markup: { remove_keyboard: true } });
  // Only their own number: a forwarded contact card has someone else's user_id (or none).
  if (m.contact.user_id !== m.from?.id) {
    await done("Please use the <b>Share my number</b> button, so it's your own number.");
    return;
  }
  const { data: link } = await supabase.from("telegram_links").select("user_id").eq("chat_id", chatId).maybeSingle();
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

const HELP =
  "This bot sends your Kicko booking confirmations and game reminders.\n\nTo connect: open Kicko → Settings → Notifications → <b>Connect Telegram</b>.\nTo stop: send /stop.";

/** Handles one update from Telegram (webhook or polling). Only private chats with the bot matter. */
export async function handleUpdate(update: any): Promise<void> {
  // Button taps and free-text replies are player actions: telegramActions.ts
  // (loaded lazily, it pulls in the booking/session controllers).
  // One line per update (no message text, no names): enough to trace a tap that went nowhere.
  console.log(`[telegram] update ${update?.update_id}: ${update?.callback_query ? `tap ${String(update.callback_query.data ?? "").split(":").slice(0, 2).join(":")}` : update?.message?.contact ? "contact" : update?.message?.text?.startsWith("/") ? update.message.text.split(" ")[0] : update?.message ? "text" : "other"}`);
  if (update?.callback_query) {
    const { handleCallback } = await import("./telegramActions.js");
    return handleCallback(update.callback_query);
  }
  const m = update?.message;
  if (!m || m.chat?.type !== "private") return;
  if (m.contact) return handleContact(m);
  if (typeof m.text !== "string") return;
  if (!m.text.startsWith("/")) {
    const { handleText } = await import("./telegramActions.js");
    if (await handleText(Number(m.chat.id), m.text)) return;
  }
  const chatId = Number(m.chat.id);
  const firstName = typeof m.from?.first_name === "string" ? m.from.first_name.slice(0, 64) : null;
  const [command, arg] = m.text.trim().split(/\s+/, 2);

  if (command === "/start" && arg && /^[a-f0-9]{24}$/.test(arg)) {
    const { data: code } = await supabase.from("telegram_link_codes").select("user_id, expires_at").eq("code", arg).maybeSingle();
    if (!code || new Date(code.expires_at).getTime() < Date.now()) {
      await sendToChat(chatId, "That link has expired. In Kicko, go to Settings → Notifications and tap <b>Connect Telegram</b> again.");
      return;
    }
    await supabase.from("telegram_link_codes").delete().eq("code", arg);
    // This chat moves to the account that just connected; that account's old chat (if any) is replaced.
    await supabase.from("telegram_links").delete().or(`chat_id.eq.${chatId},user_id.eq.${code.user_id}`);
    const { error } = await supabase.from("telegram_links").insert({ user_id: code.user_id, chat_id: chatId, first_name: firstName });
    if (error) {
      console.error("telegram link error:", error);
      await sendToChat(chatId, "Something went wrong connecting your account. Please try again from Kicko.");
      return;
    }
    const { data: user } = await supabase.from("users").select("name").eq("id", code.user_id).maybeSingle();
    const name = (user?.name ?? firstName ?? "").split(" ")[0];
    await sendToChat(
      chatId,
      `✅ <b>You're connected${name ? `, ${escapeHtml(name)}` : ""}.</b>\nGame invites, "time to pay", game-day reminders and ratings will come here with buttons, so you can answer and pay with M-Pesa right in this chat.\n\nSend /stop any time to turn this off.`,
    );
    return;
  }

  if (command === "/stop") {
    const { count } = await supabase.from("telegram_links").delete({ count: "exact" }).eq("chat_id", chatId);
    await sendToChat(chatId, count ? "Stopped. You won’t get Kicko alerts here any more. Connect again any time from Settings in Kicko." : "You’re not connected to a Kicko account.");
    return;
  }

  await sendToChat(chatId, HELP);
}

/** Production: register the webhook with Telegram at startup. Local: long-poll, if TELEGRAM_POLL=true. */
export function startTelegram(): void {
  if (!telegramConfigured) return;
  const webhookUrl = process.env.TELEGRAM_WEBHOOK_URL;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (webhookUrl && secret) {
    call("setWebhook", { url: webhookUrl, secret_token: secret, allowed_updates: ["message", "callback_query"] })
      .then((r) => console.log(r.ok ? "[telegram] webhook set" : `[telegram] setWebhook failed: ${r.description}`))
      .catch((err) => console.error("[telegram] setWebhook error:", err));
    void call("setMyCommands", { commands: [{ command: "stop", description: "Stop Kicko alerts here" }] });
    return;
  }
  if (process.env.TELEGRAM_POLL === "true") void poll();
}

async function poll(): Promise<void> {
  let offset = 0;
  console.log("[telegram] polling for updates (local)");
  for (;;) {
    try {
      const r = await call<any[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] });
      if (!r.ok) {
        if (r.error_code === 409) {
          console.log("[telegram] a webhook is set (production is receiving updates); local polling is off");
          return;
        }
        console.error("[telegram] getUpdates failed:", r.description);
        await new Promise((res) => setTimeout(res, 5000));
        continue;
      }
      for (const u of r.result ?? []) {
        offset = u.update_id + 1;
        await handleUpdate(u).catch((err) => console.error("[telegram] update error:", err));
      }
    } catch (err) {
      console.error("[telegram] polling error:", err);
      await new Promise((res) => setTimeout(res, 5000));
    }
  }
}

export function webhookSecretMatches(header: unknown): boolean {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || typeof header !== "string") return false;
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
