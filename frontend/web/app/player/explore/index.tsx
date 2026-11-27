import { VenueBrowser } from '../../../src/components/VenueBrowser';

// Signed-in player's Explore tab — the same venue list as the public
// /venues page (review P2.1), inside PlayerShell, linking to the signed-in
// booking page.
export default function Explore() {
  return <VenueBrowser mode="player" />;
}
