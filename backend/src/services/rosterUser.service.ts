/**
 * What one player may see of another on a roster. Never their email or phone.
 * Anyone can invite a number, so until that person accepts they are only "the
 * player with that number", or an invite would turn any number into a name.
 * knownIds are people whose names the viewer's side already has (teammates).
 */
export function rosterUser(row: any, viewerId: string | undefined, knownIds?: Set<string>): { id: string; name: string } | null {
  if (!row.user) return null;
  const { id, name, phone } = row.user;
  if (row.status === "accepted" || id === viewerId || knownIds?.has(id)) return { id, name };
  // Only whoever typed the number gets a reminder of which one it was.
  const digits = row.invited_by && row.invited_by === viewerId ? String(phone ?? "").replace(/\D/g, "").slice(-3) : "";
  return { id, name: digits ? `Player ending ${digits}` : "Invited player" };
}
