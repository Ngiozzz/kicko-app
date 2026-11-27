import { VenueBrowser } from '../../src/components/VenueBrowser';

// Public (no login) venue list — the shared VenueBrowser in public mode.
// Booking still needs an account, asked for after pressing Book.
export default function PublicVenues() {
  return <VenueBrowser mode="public" />;
}
