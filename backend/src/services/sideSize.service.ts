// How many players a side of a match session can hold.
//
//   players = the venue's own format (football: 5, 7, 11-a-side…)
//          ?? rugby's per-session format (sevens 7, fifteens 15, touch 6)
//          ?? the sport's default (platform_settings.sport_side_limits)
//   a side = players + that sport's subs, never above session_max_per_side
//
// A "team" game (one team playing itself) has no away side, so its one side
// gets room for both.

import type { PlatformSettings } from "./settings.service.js";

export type SideLimit = { players: number; subs: number };
export type SideLimits = Record<string, SideLimit>;

// Used if the settings row doesn't have sport_side_limits yet (migration
// 20261129000000 not applied) and for any sport missing from it.
export const DEFAULT_SIDE_LIMITS: SideLimits = {
  football: { players: 5, subs: 5 },
  basketball: { players: 5, subs: 3 },
  volleyball: { players: 6, subs: 2 },
  rugby: { players: 15, subs: 5 },
  tennis: { players: 2, subs: 0 },
  padel: { players: 2, subs: 0 },
};

const RUGBY_FORMAT_PLAYERS: Record<string, number> = { sevens: 7, fifteens: 15, touch: 6 };

export function sideLimits(settings: PlatformSettings): SideLimits {
  return { ...DEFAULT_SIDE_LIMITS, ...(settings.sport_side_limits ?? {}) };
}

/** Players on the field per side for this game. */
export function playersPerSide(sport: string | null | undefined, venueSize: number | null | undefined, format: string | null | undefined, settings: PlatformSettings): number {
  const limit = sideLimits(settings)[sport ?? ""];
  if (venueSize && venueSize > 0) return venueSize;
  if (sport === "rugby" && format && RUGBY_FORMAT_PLAYERS[format]) return RUGBY_FORMAT_PLAYERS[format];
  return limit?.players ?? settings.session_max_per_side;
}

/** The most people one side can hold: players + subs, capped by the platform ceiling. */
export function sideCapacity(
  session: { kind?: string | null; format?: string | null; venue?: { sport?: string | null; players_per_side?: number | null } | null },
  side: "home" | "away",
  settings: PlatformSettings,
): number {
  const sport = session.venue?.sport ?? null;
  const limit = sideLimits(settings)[sport ?? ""];
  // Unknown sport (or no venue loaded): fall back to the old single ceiling.
  const perSide = limit ? Math.min(playersPerSide(sport, session.venue?.players_per_side, session.format, settings) + limit.subs, settings.session_max_per_side) : settings.session_max_per_side;
  if (session.kind === "team") return side === "home" ? perSide * 2 : 0;
  return perSide;
}
