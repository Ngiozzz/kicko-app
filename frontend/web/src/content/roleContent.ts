export type Role = 'player' | 'owner' | 'manager';

export type Cta =
  | { text: string; href: '/sign-up' | '/sign-in' | '/venues' | '/demo' }
  // Opens outside the site (e.g. a WhatsApp share), in a new tab.
  | { text: string; external: string }
  | { text: string; comingSoon: true };

// Managers usually hear about Kicko before their owner does, so their tab
// hands them a ready-made WhatsApp message pointing the owner at the
// For owners tab.
export const OWNER_SHARE_TEXT =
  'Have you seen Kicko? Players book and pay for the pitch by M-Pesa, and the venue gets paid after each game. ' +
  'Have a look: https://www.kicko-app.co.ke/?for=owners';

export type RoleFaq = { q: string; a: string };

export type Step = { title: string; body: string };

export type RoleData = {
  tabLabel: string;
  eyebrow: string;
  headlineLines: [string, string, string];
  sub: string;
  primary: Cta;
  // Optional: the players tab has one button only (browse first; signing
  // up is only asked for when someone goes to book a slot).
  secondary?: Cta;
  stepsTitle: string;
  steps: [Step, Step, Step];
  faqKicker: string;
  faqIntro: string;
  faqs: RoleFaq[];
};

// Copy is deliberately honest about Kicko being pre-launch — no invented
// stats (bookings confirmed, venues onboarded) and no FAQ answers about
// features (payouts, manager permissions) that aren't built yet.
export const roleContent: Record<Role, RoleData> = {
  player: {
    tabLabel: 'For players',
    eyebrow: 'Multi-sport venue booking',
    headlineLines: ['Find a venue.', 'Pick a slot.', 'Get playing.'],
    sub: 'See which slots are free right now, book in a minute and pay with M-Pesa. Play alone or split the cost with your squad.',
    primary: { text: 'Browse venues', href: '/venues' },
    stepsTitle: 'How booking works',
    steps: [
      { title: 'Find a venue', body: 'Browse by sport and area and see which slots are free right now.' },
      { title: 'Book and pay with M-Pesa', body: 'Pay for the whole slot yourself, or split it so each player pays their own share.' },
      { title: 'Show your match code', body: 'At the pitch, give the venue your 6-digit match code and get playing.' },
    ],
    faqKicker: 'Questions players ask most',
    faqIntro: 'How booking on Kicko works.',
    faqs: [
      {
        q: 'Do I need an account to look around?',
        a: 'No. Browse venues and see which slots are free without signing up. You only create an account when you book, so we know whose game it is and where to send your M-Pesa prompt.',
      },
      {
        q: 'How do I pay?',
        a: 'With M-Pesa. When you book, a payment prompt comes up on your phone; enter your PIN and the slot is yours. A small booking fee is added to the slot price, and that’s how Kicko is paid.',
      },
      {
        q: 'Can we split the cost?',
        a: 'Yes. Start a match session, invite your squad, and each player pays their own share by M-Pesa. No more chasing friends for money after the game.',
      },
      {
        q: 'What is the match code?',
        a: 'Shortly before kick-off, your booking shows a 6-digit code. Give it to the venue when you arrive. It confirms your game happened, and if something goes wrong (say the pitch wasn’t available) you can report it before the venue is paid.',
      },
      {
        q: 'What if I need to cancel?',
        a: 'Cancel from your bookings. The earlier you cancel, the more you get back: a day or more before kick-off gets you a full refund.',
      },
      {
        q: 'What sports can I book?',
        a: 'Football, rugby, basketball, tennis, padel and volleyball, wherever venues near you have listed them.',
      },
    ],
  },
  owner: {
    tabLabel: 'For owners',
    eyebrow: 'Now onboarding early venues',
    headlineLines: ['Your venue.', 'Fully booked.', 'Zero spreadsheets.'],
    sub: 'List your venue, set your own slots and pricing, and manage bookings and payouts from one dashboard.',
    primary: { text: 'See the owner dashboard', href: '/demo' },
    secondary: { text: 'List your venue', href: '/sign-up' },
    stepsTitle: 'How it works for owners',
    steps: [
      { title: 'List your venue', body: 'Add your venue, its opening hours and your own prices for peak and off-peak hours.' },
      { title: 'Players book and pay upfront', body: 'Every booking is paid by M-Pesa before the slot is confirmed, so no more unpaid no-shows.' },
      { title: 'Get paid after the game', body: 'Enter the player’s match code at the pitch. Once the game is checked in, your payout is released.' },
    ],
    faqKicker: 'Questions owners ask most',
    faqIntro: 'What listing your venue actually involves.',
    faqs: [
      {
        q: 'Does it cost anything to list my venue?',
        a: 'No. Listing is free and Kicko takes nothing out of your slot price: you’re paid the full price you set. Players pay a small booking fee on top, and that’s how Kicko is paid.',
      },
      {
        q: 'How do I get paid?',
        a: 'Players pay by M-Pesa when they book. When they arrive, they give you a 6-digit match code, which you or your manager enter on Kicko. After a short window for any problems to be reported, your payout is released to you. If a game didn’t happen, Kicko sorts out the refund with the players.',
      },
      {
        q: 'What is the match code for?',
        a: 'It proves the game actually happened. It protects you, because you only need to enter one code to get paid, and it protects players, because their money isn’t released for a game that never took place.',
      },
      {
        q: 'Can I add staff to help run things?',
        a: 'Yes. Add managers from your dashboard. They can see bookings and check games in with the match code, while your payments and account settings stay with you.',
      },
      {
        q: 'What sports can I list?',
        a: 'Football, rugby, basketball, tennis, padel and volleyball. If you run more than one venue, you can list them all under one account.',
      },
    ],
  },
  manager: {
    tabLabel: 'For managers',
    eyebrow: 'Added by your venue owner',
    headlineLines: ['Run match day.', 'Check games in.', 'No paperwork.'],
    sub: 'Your venue owner adds you to Kicko. You see the day’s bookings and check each game in with the players’ match code. There’s no separate sign-up.',
    primary: { text: 'Manager sign in', href: '/sign-in' },
    secondary: { text: 'Send Kicko to your owner', external: `https://wa.me/?text=${encodeURIComponent(OWNER_SHARE_TEXT)}` },
    stepsTitle: 'How it works for managers',
    steps: [
      { title: 'Your owner adds you', body: 'Your venue owner creates your manager account from their dashboard.' },
      { title: 'See the day’s bookings', body: 'Sign in to see who’s booked which pitch and when.' },
      { title: 'Check games in', body: 'When players arrive, enter their match code so the game counts as played.' },
    ],
    faqKicker: 'Questions managers ask most',
    faqIntro: 'How the manager role works.',
    faqs: [
      {
        q: 'Can I sign up as a manager myself?',
        a: 'No. Your venue owner adds you from their dashboard using your phone number and sets your first password. Then you sign in here with that phone number.',
      },
      {
        q: 'What can I do once I’m added?',
        a: 'See every booking for your venue, who’s playing and when, and check games in: when players arrive, enter their 6-digit match code.',
      },
      {
        q: 'Why does the match code matter?',
        a: 'It’s how Kicko knows the game happened, and the owner is only paid once it’s entered. A missed code means the payout waits for Kicko to check, so enter it every game.',
      },
      {
        q: 'Does the owner still see everything?',
        a: 'Yes. The owner sees everything you see, plus payments and venue settings, which stay with them.',
      },
      {
        q: 'My owner isn’t on Kicko yet. What do I do?',
        a: 'Send them Kicko: use the "Send Kicko to your owner" button (on a phone it’s in the menu, top right). It opens WhatsApp with a short message and a link for owners.',
      },
    ],
  },
};
