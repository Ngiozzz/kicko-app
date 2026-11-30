import type { Role, RoleFaq } from './roleContent';

// Help Center copy (app/help.tsx), one set per role. Drafted 2026-11-30 from
// how the app actually works — anything about money (refunds, payouts, fees)
// must stay in line with the backend: pricing.service.ts (refund tiers,
// booking fee never refunded), matchCode.service.ts (code shows before
// kick-off, payout held without a code), sendGameReminders.ts (1 hour).
// Refund percentages and timings are admin settings, so the copy describes
// them in words rather than hard-coding numbers that could change.

export type HelpTopic = { title: string; faqs: RoleFaq[] };

export type HelpRole = {
  tab: string;
  intro: string;
  /** Why installing Kicko matters, for this role. Keep each line true today. */
  installWhy: { title: string; body: string }[];
  topics: HelpTopic[];
};

export const helpContent: Record<Role, HelpRole> = {
  player: {
    tab: 'Players',
    intro: 'Booking pitches and courts, paying with M-Pesa, playing with friends, and getting to your game on time.',
    installWhy: [
      { title: 'Never miss kick-off', body: 'Get a reminder an hour before your game, with directions and your match code one tap away.' },
      { title: 'Booking updates as they happen', body: 'Payments, friends joining your split, changes to your game: they pop up on your phone, not just in your inbox.' },
      { title: 'One tap from your home screen', body: 'Kicko opens full screen like any other app. No typing the address, no lost tabs.' },
      { title: 'On iPhone, it’s the only way to get alerts', body: 'Apple only lets websites send notifications once they’re added to the Home Screen.' },
    ],
    topics: [
      {
        title: 'Booking',
        faqs: [
          { q: 'How do I book a pitch or court?', a: 'Open Explore, pick a venue, choose the day and the hours you want, then tap Book. You can look around without an account; you only sign in when you book.' },
          { q: 'Why are some hours greyed out?', a: 'They’re already booked, or the hour has already started. Kicko works on Kenya time and blocks hours as soon as they begin.' },
          { q: 'Where do I find my bookings?', a: 'Under Bookings. Each one shows the venue, time, what you paid and, close to kick-off, your match code.' },
          { q: 'What sports can I book?', a: 'Football, rugby, basketball, tennis, padel and volleyball, wherever venues near you have listed them.' },
        ],
      },
      {
        title: 'Paying',
        faqs: [
          { q: 'How do I pay?', a: 'With M-Pesa. When you book, a payment prompt comes up on your phone. Enter your M-Pesa PIN and the slot is yours.' },
          { q: 'What is the booking fee?', a: 'A small fee added on top of the venue’s price. It’s how Kicko is paid; the venue gets the full price they set.' },
          { q: 'The M-Pesa prompt didn’t show up. What now?', a: 'Check your phone is on and has signal, then try booking again. Unpaid slots are released after a short while, so nobody is charged for a slot that wasn’t paid for.' },
        ],
      },
      {
        title: 'Playing with friends',
        faqs: [
          { q: 'Can we split the cost?', a: 'Yes. Choose to split when you book and add your friends’ phone numbers. Each person pays their own share by M-Pesa, so nobody chases anyone for money after the game.' },
          { q: 'What are Open Sessions?', a: 'Games other players have set up that still have space. Open Sessions shows how full each one is and what you’d pay, and you can join with one tap.' },
          { q: 'How do teams work?', a: 'Make a team for the people you play with and send them the invite link on WhatsApp, even if they’re not on Kicko yet. The captain or an organiser can then book games for the whole team.' },
        ],
      },
      {
        title: 'On game day',
        faqs: [
          { q: 'What is the match code?', a: 'Shortly before kick-off your booking shows a 6-digit code. Give it to the venue when you arrive. It confirms your game happened, and protects your money if it didn’t.' },
          { q: 'Something went wrong at the venue. What do I do?', a: 'Don’t give the match code if the game didn’t happen (say the pitch wasn’t available). Report it from your booking or email us. The venue isn’t paid until it’s sorted out.' },
          { q: 'When do I get my game reminder?', a: 'About an hour before kick-off. With the Kicko app installed and reminders on, it pops up on your phone; otherwise we send it by text or email.' },
        ],
      },
      {
        title: 'Cancelling and refunds',
        faqs: [
          { q: 'How do I cancel?', a: 'Open the booking and tap Cancel. For a split booking, only the person who started it can cancel.' },
          { q: 'How much do I get back?', a: 'The earlier you cancel, the more you get back. A day or more before kick-off gets you the full slot price back; closer to kick-off you get back less. The booking fee isn’t refunded.' },
          { q: 'How do refunds reach me?', a: 'To the M-Pesa number you paid with. If it hasn’t arrived, email us with the booking details and we’ll check.' },
        ],
      },
      {
        title: 'Your account and notifications',
        faqs: [
          { q: 'How do I turn on game reminders?', a: 'Install Kicko (see above), open it from your home screen, then go to Settings → Notifications and switch it on. Do this on each phone you use.' },
          { q: 'My phone says it can’t receive notifications.', a: 'Some phones, like China-market Xiaomi and Huawei, don’t have the Google service web notifications need. That’s the phone, not your account: we text your game reminders instead.' },
          { q: 'Can I use dark mode?', a: 'Yes. Settings → Appearance. Kicko remembers your choice on that device.' },
        ],
      },
    ],
  },

  owner: {
    tab: 'Owners',
    intro: 'Listing your venue, setting prices, checking games in, and getting paid.',
    installWhy: [
      { title: 'Know the moment you’re booked', body: 'New bookings, payouts and reviews pop up on your phone, even with Kicko closed.' },
      { title: 'Your dashboard, one tap away', body: 'Today’s bookings, payments and venues open straight from your home screen, full screen, like any other app.' },
      { title: 'Ready at the gate', body: 'Players hand you a match code when they arrive. With Kicko installed it takes seconds to enter, even while you’re busy.' },
      { title: 'On iPhone, it’s the only way to get alerts', body: 'Apple only lets websites send notifications once they’re added to the Home Screen.' },
    ],
    topics: [
      {
        title: 'Getting started',
        faqs: [
          { q: 'Does it cost anything to list my venue?', a: 'No. Listing is free and Kicko takes nothing out of your slot price: you’re paid the full price you set. Players pay a small booking fee on top.' },
          { q: 'How do I list a venue?', a: 'From your dashboard, go to Venues and add one: name, location, sport, photos, opening hours and prices. Kicko reviews each new venue before it goes live, and lets you know when it’s approved.' },
          { q: 'Can I list more than one venue?', a: 'Yes. All your venues sit under one account, each with its own prices, hours and bookings.' },
          { q: 'What sports can I list?', a: 'Football, rugby, basketball, tennis, padel and volleyball.' },
        ],
      },
      {
        title: 'Prices and bookings',
        faqs: [
          { q: 'How do peak and off-peak prices work?', a: 'You set two hourly prices for each venue: one for your busy (peak) hours and one for the rest. Players see the right price for the hours they pick.' },
          { q: 'Where do I see my bookings?', a: 'Under Bookings: who’s playing, when, at which venue, and whether they’ve paid.' },
          { q: 'How do I get told about new bookings?', a: 'Install Kicko (see above), open it from your home screen, then go to Settings → Notifications and switch it on. Do it on each phone you use. Your managers can turn it on for themselves too.' },
          { q: 'What happens when a player cancels?', a: 'The slot opens up again for others to book. How much the player gets back depends on how early they cancelled.' },
        ],
      },
      {
        title: 'Match codes and payouts',
        faqs: [
          { q: 'How do I get paid?', a: 'Players pay by M-Pesa when they book. When they arrive they give you a 6-digit match code, which you or your manager enter on Kicko. After a short window for any problem to be reported, your payout is released.' },
          { q: 'Why does the match code matter?', a: 'It proves the game happened. One code is all you need to get paid. Without it, the payout waits for Kicko to check, so enter it every game.' },
          { q: 'Where do I see my payouts?', a: 'Under Payments: what’s been paid out, what’s on its way, and anything waiting on a match code.' },
          { q: 'Where are payouts sent?', a: 'To the payout details you set on each venue. Keep them up to date, or the payout can’t be sent and you’ll get an email asking you to fix them.' },
        ],
      },
      {
        title: 'Managers',
        faqs: [
          { q: 'Can I add staff to help run things?', a: 'Yes. Add managers from your dashboard with their phone number and a first password. They sign in with that phone number.' },
          { q: 'What can managers see and do?', a: 'They see bookings for your venue and check games in with the match code. Payments, payouts and account settings stay with you.' },
        ],
      },
    ],
  },

  manager: {
    tab: 'Managers',
    intro: 'Running the venue day to day: today’s games and checking players in.',
    installWhy: [
      { title: 'Know the moment a slot is booked', body: 'New bookings for your venue pop up on your phone, even with Kicko closed.' },
      { title: 'Today’s games, one tap away', body: 'Open the bookings list straight from your home screen, full screen, like any other app.' },
      { title: 'Check players in fast', body: 'Players give you a 6-digit match code when they arrive. With Kicko installed, entering it takes seconds.' },
      { title: 'Works on Android and iPhone', body: 'Nothing to download from an app store: Kicko installs straight from your browser in a few seconds.' },
    ],
    topics: [
      {
        title: 'Getting started',
        faqs: [
          { q: 'Can I sign up as a manager myself?', a: 'No. Your venue owner adds you from their dashboard using your phone number and sets your first password. Then you sign in with that phone number.' },
          { q: 'My owner isn’t on Kicko yet. What do I do?', a: 'Send them Kicko: use the “Send Kicko to your owner” button (on a phone it’s in the menu, top right). It opens WhatsApp with a short message and a link for owners.' },
        ],
      },
      {
        title: 'Game day',
        faqs: [
          { q: 'How do I check a game in?', a: 'When the players arrive, ask for their 6-digit match code and type it in on your dashboard, next to their game. That confirms the game happened.' },
          { q: 'The players don’t have a code.', a: 'The code appears on their booking shortly before kick-off; ask them to open Kicko and check. If they still can’t find it, let the game go ahead and tell your owner: the payout waits for Kicko to check instead.' },
          { q: 'Why does the match code matter?', a: 'It’s how Kicko knows the game happened, and the owner is only paid once it’s entered. A missed code means the payout waits, so enter it every game.' },
        ],
      },
      {
        title: 'Your access',
        faqs: [
          { q: 'What can I see?', a: 'Every booking for your venue: who’s playing and when. Payments, payouts and venue settings stay with your owner.' },
          { q: 'How do I get told about new bookings?', a: 'Install Kicko (see above), open it from your home screen, then go to Settings → Notifications and switch it on.' },
          { q: 'I forgot my password.', a: 'Ask your venue owner: they set up your account. If you still can’t get in, email us.' },
        ],
      },
    ],
  },
};
