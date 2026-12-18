/**
 * A suspended account's login is banned in Supabase (backend
 * loginBlock.service.ts), so sign-in fails with "User is banned".
 * Show it in the same words the API uses.
 */
export function explainBanned(message: string): string {
  return /banned/i.test(message) ? 'This account has been suspended. Contact Kicko support if you think this is a mistake.' : message;
}
