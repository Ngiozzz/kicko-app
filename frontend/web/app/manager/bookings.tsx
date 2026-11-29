import { BookingsBoard } from '../../src/components/venue/BookingsBoard';

// Same screen as /owner/bookings. bookingsApi.venue() is already scoped to the
// manager's one venue on the backend (listVenueBookings), so the venue filter
// never shows here.
export default function ManagerBookings() {
  return <BookingsBoard />;
}
