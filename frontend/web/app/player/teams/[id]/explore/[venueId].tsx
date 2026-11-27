import { useLocalSearchParams } from 'expo-router';
import { VenueBookingScreen } from '../../../../../src/components/player/VenueBookingScreen';

// Team mode → Explore → a venue: the same booking page as solo, with every
// booking made for this team.
export default function TeamVenue() {
  const { id, venueId } = useLocalSearchParams<{ id: string; venueId: string }>();
  return <VenueBookingScreen venueId={venueId} teamId={id} />;
}
