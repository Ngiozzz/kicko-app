import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { getPlatformSettings, invalidateSettingsCache, SETTINGS_COLUMNS } from "../services/settings.service.js";

/** Any authenticated user can read these — players need them for live fee/refund previews, not just admins. */
export async function getSettings(req: Request, res: Response) {
  try {
    const settings = await getPlatformSettings();
    res.status(200).json({ settings });
  } catch {
    res.status(500).json({ error: "Could not load platform settings." });
  }
}

function isValidServiceFeeTiers(tiers: unknown): tiers is { max: number | null; fee: number }[] {
  if (!Array.isArray(tiers) || tiers.length === 0) return false;
  return tiers.every((t) => (t.max === null || typeof t.max === "number") && typeof t.fee === "number" && t.fee >= 0);
}

function isValidRefundTiers(tiers: unknown): tiers is { min_hours: number; pct: number }[] {
  if (!Array.isArray(tiers) || tiers.length === 0) return false;
  return tiers.every((t) => typeof t.min_hours === "number" && t.min_hours >= 0 && typeof t.pct === "number" && t.pct >= 0 && t.pct <= 100);
}

/** Admin-only. Overwrites the singleton settings row and invalidates the read cache so the change is live immediately. */
export async function updateSettings(req: Request, res: Response) {
  const isApprovedAdmin = req.user!.role === "ceo" || (req.user!.role === "admin" && req.user!.admin_approved_at);
  if (!isApprovedAdmin) return res.status(403).json({ error: "Admin access only." });

  const { service_fee_tiers, refund_tiers, walk_in_refund_pct, session_join_window_minutes, session_pay_window_minutes, session_decision_grace_minutes, session_max_per_side } =
    req.body;

  if (!isValidServiceFeeTiers(service_fee_tiers)) return res.status(400).json({ error: "service_fee_tiers must be a non-empty array of { max, fee }." });
  if (!isValidRefundTiers(refund_tiers)) return res.status(400).json({ error: "refund_tiers must be a non-empty array of { min_hours, pct }." });
  if (typeof walk_in_refund_pct !== "number" || walk_in_refund_pct < 0 || walk_in_refund_pct > 100) {
    return res.status(400).json({ error: "walk_in_refund_pct must be a number between 0 and 100." });
  }
  for (const [key, value] of Object.entries({ session_join_window_minutes, session_pay_window_minutes, session_decision_grace_minutes, session_max_per_side })) {
    if (typeof value !== "number" || value <= 0) return res.status(400).json({ error: `${key} must be a positive number.` });
  }

  // Match-code windows are optional in the body so older admin screens that
  // don't send them keep working; when sent, 0–240 minutes (DB checks too).
  const matchCodeFields: Record<string, number> = {};
  for (const key of ["match_code_show_before_minutes", "match_code_entry_after_minutes", "payout_hold_minutes"] as const) {
    const value = req.body[key];
    if (value === undefined) continue;
    const min = key === "match_code_entry_after_minutes" ? 5 : 0;
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > 240) {
      return res.status(400).json({ error: `${key} must be a whole number of minutes between ${min} and 240.` });
    }
    matchCodeFields[key] = value;
  }

  // Per-sport side sizes: optional in the body (older admin screens don't send it).
  const extra: Record<string, unknown> = {};
  if (req.body.sport_side_limits !== undefined) {
    const limits = req.body.sport_side_limits;
    const ok =
      limits &&
      typeof limits === "object" &&
      !Array.isArray(limits) &&
      Object.values(limits).every(
        (l: any) => l && Number.isInteger(l.players) && l.players >= 1 && l.players <= 15 && Number.isInteger(l.subs) && l.subs >= 0 && l.subs <= 10,
      );
    if (!ok) return res.status(400).json({ error: "Each sport needs whole numbers: 1–15 players and 0–10 subs." });
    extra.sport_side_limits = limits;
  }

  const { data, error } = await supabase
    .from("platform_settings")
    .update({
      ...extra,
      service_fee_tiers,
      refund_tiers,
      walk_in_refund_pct,
      session_join_window_minutes,
      session_pay_window_minutes,
      session_decision_grace_minutes,
      session_max_per_side,
      ...matchCodeFields,
      updated_by: req.user!.id,
    })
    .eq("id", true)
    .select(SETTINGS_COLUMNS)
    .single();

  if (error || !data) return res.status(500).json({ error: "Could not update platform settings." });

  invalidateSettingsCache();
  res.status(200).json({ settings: data });
}
