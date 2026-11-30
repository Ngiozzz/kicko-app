import type { Request, Response } from "express";
import { supabase } from "../config/supabase.js";
import { recomputeSessionFunding } from "./sessions.controller.js";
import { recomputeSplitBookingFunding } from "./bookings.controller.js";
import { confirmTournamentEntry } from "./tournaments.controller.js";
import { notify } from "../services/notifications.service.js";
import { sendTemplatedEmail, FRONTEND_URL } from "../services/email.service.js";
import { sendSms } from "../services/sms.service.js";

/**
 * Resolves a pending payment to success and confirms whatever it was paying
 * for. Stands in for Safaricom's async STK push callback — in the stub
 * world there's no real phone to enter a PIN on, so the client calls this
 * directly (mirrors explore-venue.html's "Simulate M-Pesa confirmation"
 * link). Swapping in real Daraja later means this same resolution logic
 * moves behind a webhook route instead of a client-callable endpoint.
 */
export async function confirmPayment(req: Request, res: Response) {
  const { data: payment, error: fetchError } = await supabase
    .from("payments")
    .select("*")
    .eq("id", req.params.id)
    .eq("payer_id", req.user!.id)
    .maybeSingle();

  if (fetchError) return res.status(500).json({ error: "Could not load payment." });
  if (!payment) return res.status(404).json({ error: "Payment not found." });
  if (payment.status !== "pending") return res.status(400).json({ error: `Payment is already ${payment.status}.` });

  const { error: paymentUpdateError } = await supabase
    .from("payments")
    .update({ status: "success", completed_at: new Date().toISOString() })
    .eq("id", payment.id);
  if (paymentUpdateError) return res.status(500).json({ error: "Could not confirm payment." });

  if (payment.purpose === "booking") {
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .update({ status: "confirmed", payment_status: "paid" })
      .eq("id", payment.booking_id)
      .select("*, venue:venues(id, name, owner_id, price_peak)")
      .single();

    if (bookingError || !booking) return res.status(500).json({ error: "Payment confirmed but the booking could not be updated." });

    await supabase.from("payouts").insert({
      booking_id: booking.id,
      venue_id: booking.venue_id,
      owner_id: booking.venue.owner_id,
      amount: booking.subtotal,
      status: "pending",
    });

    const when = new Date(booking.start_at).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    await notify({
      userId: payment.payer_id,
      type: "booking_confirmed",
      title: "Booking confirmed",
      body: `${booking.venue.name} · ${when}`,
      link: `/player/bookings/${booking.id}`,
    });

    const { data: player } = await supabase.from("users").select("name, email").eq("id", payment.payer_id).maybeSingle();
    if (player?.email) {
      await sendTemplatedEmail("booking_confirmed", player.email, {
        name: player.name,
        venueName: booking.venue.name,
        when,
        amount: `KES ${booking.total_amount.toLocaleString()}`,
        organizerName: player.name,
        bookingUrl: `${FRONTEND_URL}/player/bookings/${booking.id}`,
        manageNotificationsUrl: `${FRONTEND_URL}/player/settings`,
      });
    }
    await sendSms({
      to: payment.phone_number,
      message: `Kicko: your slot at ${booking.venue.name} on ${when} is confirmed. Paid KES ${booking.total_amount.toLocaleString()}.`,
    });

    // Owner and, if the venue has one, their assigned manager both run
    // day-to-day for this venue — both should know a slot just got booked.
    const { data: staff } = await supabase
      .from("users")
      .select("id, email")
      .eq("venue_id", booking.venue_id)
      .eq("role", "manager");
    const { data: owner } = await supabase.from("users").select("email").eq("id", booking.venue.owner_id).maybeSingle();
    const recipients = [{ id: booking.venue.owner_id, email: owner?.email, base: "/owner" }, ...(staff ?? []).map((s) => ({ id: s.id, email: s.email, base: "/manager" }))];
    for (const recipient of recipients) {
      await notify({
        userId: recipient.id,
        type: "new_booking",
        title: "New booking",
        body: `${booking.venue.name} · ${when} · KES ${booking.subtotal.toLocaleString()}`,
        link: `${recipient.base}/bookings`,
      });
      if (recipient.email) {
        await sendTemplatedEmail("new_booking", recipient.email, {
          venueName: booking.venue.name,
          when,
          amount: `KES ${booking.subtotal.toLocaleString()}`,
          dashboardUrl: `${FRONTEND_URL}${recipient.base === "/owner" ? "/owner/payments" : "/manager/bookings"}`,
          manageNotificationsUrl: `${FRONTEND_URL}${recipient.base}/settings`,
        });
      }
    }

    return res.status(200).json({ booking });
  }

  if (payment.purpose === "session_share" || payment.purpose === "session_topup" || payment.purpose === "session_remainder") {
    if (payment.purpose === "session_share") {
      await supabase.from("session_participants").update({ paid: true, paid_amount: payment.amount }).eq("id", payment.session_participant_id);
    }
    const { session, funded } = await recomputeSessionFunding(payment.session_participant_id);
    return res.status(200).json({ session, funded });
  }

  if (payment.purpose === "split_share") {
    await supabase.from("booking_participants").update({ paid: true, paid_amount: payment.amount }).eq("booking_id", payment.booking_id).eq("user_id", payment.payer_id);
    const { booking, funded } = await recomputeSplitBookingFunding(payment.booking_id);
    return res.status(200).json({ booking, funded });
  }

  if (payment.purpose === "tournament_entry") {
    const { registration } = await confirmTournamentEntry(payment.tournament_team_id);
    return res.status(200).json({ registration });
  }

  if (payment.purpose === "venue_photo_assist") {
    const { data: venue, error: venueError } = await supabase
      .from("venues")
      .update({ photo_assist_requested_at: new Date().toISOString() })
      .eq("id", payment.venue_id)
      .select("*")
      .single();
    if (venueError || !venue) return res.status(500).json({ error: "Payment confirmed but the venue could not be updated." });

    const { data: admins } = await supabase.from("users").select("id").in("role", ["admin", "ceo"]);
    for (const admin of admins ?? []) {
      await notify({
        userId: admin.id,
        type: "venue_photo_assist_requested",
        title: "Photo upload requested",
        body: `${venue.name} — owner paid KES ${Number(payment.amount).toLocaleString()} for admin to add photos`,
        link: `/admin-dashboard/venues/${venue.id}`,
      });
    }

    return res.status(200).json({ venue });
  }

  res.status(200).json({ payment: { ...payment, status: "success" } });
}
