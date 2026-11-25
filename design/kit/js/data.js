/*
  Kicko mock data. Every screen in design/kit reads from this file.

  >>> VENUE DETAILS ARE PLACEHOLDERS <<<
  Areas, pitch sizes, prices, hours, amenities and owner names below were made up to look
  plausible. Correct them here and every screen updates.

  Dates: `day` is days from today (0 = today, -3 = three days ago), `at` is the kick-off time.
  Prices are KES per hour. Peak = weekdays from 17:00 and all day Saturday and Sunday.
*/
window.KICKO = {
  venues: [
    {
      id: 'twin-turf', name: 'Twin Turf', area: 'Syokimau', address: 'Off Katani Road, Syokimau',
      pitches: [{ id: 'A', name: 'Pitch A', size: '7-a-side' }, { id: 'B', name: 'Pitch B', size: '7-a-side' }],
      peak: 3000, offPeak: 2200, open: '06:00', close: '23:00', surface: 'Artificial turf',
      amenities: ['Floodlights', 'Changing rooms', 'Parking', 'Drinking water'],
      rating: 4.6, reviews: 18, owner: 'u-peter', managers: ['u-sam'], status: 'verified',
      payout: { type: 'M-Pesa number', number: '0722 418 903' }, joined: -41,
      blurb: 'Two 7-a-side pitches side by side, so two games can kick off at the same time. Floodlit until 23:00.'
    },
    {
      id: 'destiny', name: 'Destiny 11-aside', area: 'Syokimau', address: 'Mombasa Road service lane, Syokimau',
      pitches: [{ id: 'F', name: 'Full pitch', size: '11-a-side' }],
      peak: 7000, offPeak: 5000, open: '06:00', close: '22:00', surface: 'Artificial turf',
      amenities: ['Floodlights', 'Changing rooms', 'Showers', 'Parking', 'Spectator stand'],
      rating: 4.4, reviews: 11, owner: 'u-grace', managers: [], status: 'verified',
      payout: { type: 'Paybill', number: '247247', account: 'DESTINY11' }, joined: -33,
      blurb: 'A full-size 11-a-side pitch for league games, friendlies and tournaments.'
    },
    {
      id: 'triple-7', name: 'Triple 7', area: 'Syokimau', address: 'Behind Gateway Mall, Syokimau',
      pitches: [{ id: '1', name: 'Pitch 1', size: '7-a-side' }, { id: '2', name: 'Pitch 2', size: '7-a-side' }, { id: '3', name: 'Pitch 3', size: '7-a-side' }],
      peak: 2800, offPeak: 2000, open: '06:00', close: '00:00', surface: 'Artificial turf',
      amenities: ['Floodlights', 'Parking', 'Café', 'Bibs and balls'],
      rating: 4.7, reviews: 26, owner: 'u-daniel', managers: ['u-faith'], status: 'verified',
      payout: { type: 'Till', number: '5521907' }, joined: -12,
      blurb: 'Three 7-a-side pitches open until midnight, with a café for after the game.'
    }
  ],

  users: {
    'u-kevin':  { name: 'Kevin Ochieng', role: 'player', phone: '0712 345 678', email: 'kevin.ochieng@gmail.com', joined: -60 },
    'u-brian':  { name: 'Brian Otieno', role: 'player', phone: '0723 110 482', joined: -55 },
    'u-dennis': { name: 'Dennis Kiprop', role: 'player', phone: '0700 220 118', joined: -50 },
    'u-joseph': { name: 'Joseph Mutua', role: 'player', phone: '0711 908 337', joined: -48 },
    'u-moses':  { name: 'Moses Kibet', role: 'player', phone: '0745 300 912', joined: -40 },
    'u-paul':   { name: 'Paul Kimani', role: 'player', phone: '0729 551 006', joined: -38 },
    'u-collins':{ name: 'Collins Wekesa', role: 'player', phone: '0790 112 774', joined: -35 },
    'u-victor': { name: 'Victor Mutiso', role: 'player', phone: '0757 003 218', joined: -30 },
    'u-eric':   { name: 'Eric Njoroge', role: 'player', phone: '0718 664 540', joined: -28 },
    'u-ian':    { name: 'Ian Kamau', role: 'player', phone: '0702 777 130', joined: -25 },
    'u-felix':  { name: 'Felix Odhiambo', role: 'player', phone: '0733 482 951', joined: -21 },
    'u-amina':  { name: 'Amina Hassan', role: 'player', phone: '0726 019 884', joined: -20 },
    'u-mercy':  { name: 'Mercy Njeri', role: 'player', phone: '0791 260 335', joined: -18 },
    'u-ali':    { name: 'Ali Abdi', role: 'player', phone: '0714 905 662', joined: -15 },
    'u-tony':   { name: 'Tony Gitau', role: 'player', phone: '0748 330 199', joined: -9 },
    'u-sharon': { name: 'Sharon Atieno', role: 'player', phone: '0768 221 410', joined: -4 },
    'u-peter':  { name: 'Peter Mwangi', role: 'owner', phone: '0722 418 903', email: 'peter@twinturf.co.ke', joined: -41 },
    'u-grace':  { name: 'Grace Wanjiku', role: 'owner', phone: '0733 902 117', email: 'grace.wanjiku@gmail.com', joined: -33 },
    'u-daniel': { name: 'Daniel Kioko', role: 'owner', phone: '0710 556 043', email: 'triple7syokimau@gmail.com', joined: -12 },
    'u-sam':    { name: 'Samuel Kariuki', role: 'manager', phone: '0701 334 865', venue: 'twin-turf', joined: -40 },
    'u-faith':  { name: 'Faith Mwangi', role: 'manager', phone: '0795 448 020', venue: 'triple-7', joined: -10 },
    'u-admin':  { name: 'Glenn N.', role: 'admin', email: 'info@kicko-app.co.ke', joined: -120 }
  },

  /* Who is signed in, per section */
  session: { player: 'u-kevin', owner: 'u-peter', manager: 'u-sam', admin: 'u-admin' },

  /* Bookings. type: solo | split | game (an open game). code: match code state for the payout */
  bookings: [
    { id: 'KB-3141', venue: 'twin-turf', pitch: 'A', day: 0, at: '19:00', hours: 1, by: 'u-kevin', type: 'split', status: 'confirmed',
      squad: ['u-kevin', 'u-brian', 'u-dennis', 'u-joseph', 'u-moses', 'u-paul', 'u-collins', 'u-victor', 'u-eric', 'u-ian', 'u-felix', 'u-ali'],
      paid: ['u-kevin', 'u-brian', 'u-dennis', 'u-joseph', 'u-moses', 'u-paul', 'u-collins', 'u-victor', 'u-eric', 'u-ali'],
      code: '481 207', codeState: 'shown', receipt: 'TKP4X2LMNP' },
    { id: 'KB-3156', venue: 'triple-7', pitch: '2', day: 2, at: '07:00', hours: 1, by: 'u-kevin', type: 'solo', status: 'confirmed', codeState: 'later', receipt: 'TKQ8T1QWER' },
    { id: 'KB-3160', venue: 'destiny', pitch: 'F', day: 5, at: '16:00', hours: 2, by: 'u-kevin', type: 'game', game: 'G-88', status: 'pending_payment', codeState: 'later' },
    { id: 'KB-3098', venue: 'twin-turf', pitch: 'B', day: -3, at: '20:00', hours: 1, by: 'u-kevin', type: 'split', status: 'completed',
      squad: ['u-kevin', 'u-brian', 'u-dennis', 'u-joseph', 'u-moses', 'u-paul', 'u-collins', 'u-victor', 'u-eric', 'u-ian'],
      paid: ['u-kevin', 'u-brian', 'u-dennis', 'u-joseph', 'u-moses', 'u-paul', 'u-collins', 'u-victor', 'u-eric', 'u-ian'], codeState: 'entered', receipt: 'TKM2A9PLQZ' },
    { id: 'KB-3071', venue: 'triple-7', pitch: '1', day: -7, at: '18:00', hours: 1, by: 'u-kevin', type: 'solo', status: 'cancelled', refundPct: 90, receipt: 'TKJ7Y3BVCX' },

    /* Other people's bookings, seen by owners, managers and admin */
    { id: 'KB-3139', venue: 'twin-turf', pitch: 'B', day: 0, at: '06:30', hours: 1, by: 'u-tony', type: 'solo', status: 'completed', codeState: 'entered' },
    { id: 'KB-3142', venue: 'twin-turf', pitch: 'B', day: 0, at: '17:00', hours: 1, by: 'u-amina', type: 'split', status: 'in_hold', codeState: 'hold', squad: [], paid: [] },
    { id: 'KB-3143', venue: 'twin-turf', pitch: 'B', day: 0, at: '19:00', hours: 1, by: 'u-collins', type: 'solo', status: 'confirmed', codeState: 'shown' },
    { id: 'KB-3144', venue: 'twin-turf', pitch: 'A', day: 0, at: '20:00', hours: 2, by: 'u-felix', type: 'split', status: 'confirmed', codeState: 'later' },
    { id: 'KB-3145', venue: 'twin-turf', pitch: 'B', day: 0, at: '21:00', hours: 1, by: null, walkIn: 'Walk-in · Omondi', type: 'solo', status: 'confirmed', codeState: 'none' },
    { id: 'KB-3150', venue: 'twin-turf', pitch: 'A', day: 1, at: '18:00', hours: 1, by: 'u-mercy', type: 'solo', status: 'confirmed', codeState: 'later' },
    { id: 'KB-3151', venue: 'twin-turf', pitch: 'B', day: 1, at: '19:00', hours: 1, by: 'u-ian', type: 'split', status: 'pending_payment', codeState: 'later' },
    { id: 'KB-3152', venue: 'twin-turf', pitch: 'A', day: 2, at: '18:00', hours: 1, by: 'u-sharon', type: 'game', game: 'G-86', status: 'confirmed', codeState: 'later' },
    { id: 'KB-3120', venue: 'twin-turf', pitch: 'A', day: -1, at: '19:00', hours: 1, by: 'u-paul', type: 'solo', status: 'held', codeState: 'no_code', holdReason: 'no_code' },
    { id: 'KB-3118', venue: 'twin-turf', pitch: 'B', day: -1, at: '20:00', hours: 1, by: 'u-victor', type: 'split', status: 'held', codeState: 'reported', holdReason: 'reported', report: 'Floodlights on Pitch B were off for the first 25 minutes.' },
    { id: 'KB-3110', venue: 'destiny', pitch: 'F', day: -2, at: '16:00', hours: 2, by: 'u-joseph', type: 'split', status: 'completed', codeState: 'entered' },
    { id: 'KB-3125', venue: 'triple-7', pitch: '3', day: -1, at: '21:00', hours: 1, by: 'u-ali', type: 'solo', status: 'completed', codeState: 'entered' }
  ],

  /* Open games (match sessions). phase: joining | paying | funded | awaiting_decision | cancelled */
  games: [
    { id: 'G-87', title: 'Night 7s', venue: 'triple-7', pitch: '1', day: 1, at: '20:00', hours: 1, organizer: 'u-brian', perSide: 7, phase: 'joining',
      home: ['u-brian', 'u-dennis', 'u-moses', 'u-eric', 'u-ali'], away: ['u-tony', 'u-ian', 'u-felix', 'u-sharon'], open: true, level: 'Casual' },
    { id: 'G-88', title: 'Destiny friendly, 11 a side', venue: 'destiny', pitch: 'F', day: 5, at: '16:00', hours: 2, organizer: 'u-kevin', perSide: 11, phase: 'joining',
      home: ['u-kevin', 'u-brian', 'u-dennis', 'u-joseph', 'u-moses', 'u-paul', 'u-collins', 'u-victor'], away: ['u-eric', 'u-ian', 'u-felix', 'u-ali', 'u-tony', 'u-amina', 'u-mercy'], open: true, level: 'Competitive' },
    { id: 'G-86', title: 'After-work 7s', venue: 'twin-turf', pitch: 'A', day: 2, at: '18:00', hours: 1, organizer: 'u-sharon', perSide: 7, phase: 'paying',
      home: ['u-sharon', 'u-kevin', 'u-amina', 'u-mercy', 'u-tony', 'u-ian', 'u-felix'], away: ['u-paul', 'u-collins', 'u-victor', 'u-eric', 'u-ali', 'u-joseph', 'u-moses'],
      paid: ['u-sharon', 'u-amina', 'u-mercy', 'u-paul', 'u-collins', 'u-victor', 'u-eric', 'u-ali'], open: true, level: 'Casual', payBy: 18 },
    { id: 'G-89', title: 'Early birds', venue: 'triple-7', pitch: '3', day: 3, at: '06:30', hours: 1, organizer: 'u-joseph', perSide: 7, phase: 'joining',
      home: ['u-joseph', 'u-paul', 'u-victor', 'u-collins'], away: ['u-moses', 'u-ali', 'u-felix'], open: true, level: 'Casual' },
    { id: 'G-80', title: 'Sunday 7s', venue: 'twin-turf', pitch: 'B', day: -4, at: '10:00', hours: 1, organizer: 'u-dennis', perSide: 7, phase: 'cancelled',
      home: ['u-dennis', 'u-kevin', 'u-ian'], away: ['u-tony'], open: true, reason: 'Not enough players joined before the deadline' }
  ],

  teams: [
    { id: 'T-12', name: 'Syokimau Rangers', short: 'SR', captain: 'u-kevin', home: 'twin-turf',
      members: ['u-kevin', 'u-brian', 'u-dennis', 'u-joseph', 'u-moses', 'u-paul', 'u-collins', 'u-victor', 'u-eric', 'u-ian', 'u-felix', 'u-ali'],
      record: { p: 9, w: 5, d: 2, l: 2 }, invites: ['u-tony'] },
    { id: 'T-15', name: 'Katani FC', short: 'KF', captain: 'u-sharon', home: 'triple-7',
      members: ['u-sharon', 'u-kevin', 'u-amina', 'u-mercy', 'u-tony', 'u-ian', 'u-felix'], record: { p: 4, w: 1, d: 1, l: 2 }, invites: [] }
  ],

  tournaments: [
    { id: 'TR-3', name: 'Syokimau 7s Cup', venue: 'twin-turf', day: 18, days: 2, format: '7-a-side · 8 teams · groups then knockout', fee: 7000, prize: 'KES 30,000 and the trophy',
      teams: ['Syokimau Rangers', 'Katani FC', 'Gateway Strikers', 'SGR Old Boys', 'Mlolongo United'], max: 8, status: 'open', closes: 14 },
    { id: 'TR-2', name: 'Destiny Sunday League', venue: 'destiny', day: -14, days: 49, format: '11-a-side · 6 teams · home and away', fee: 12000, prize: 'League trophy',
      teams: ['Syokimau Rangers', 'Mombasa Road FC', 'Airport View', 'Kyangombe Stars', 'Signature Boys', 'Syokimau Vets'], max: 6, status: 'running',
      table: [['Mombasa Road FC', 2, 2, 0, 0, 6], ['Syokimau Rangers', 2, 1, 1, 0, 4], ['Airport View', 2, 1, 0, 1, 3], ['Kyangombe Stars', 2, 0, 2, 0, 2], ['Signature Boys', 2, 0, 1, 1, 1], ['Syokimau Vets', 2, 0, 0, 2, 0]] }
  ],

  reviews: [
    { venue: 'twin-turf', by: 'u-brian', stars: 5, day: -3, text: 'Turf is in good shape and the lights are bright. Booked Pitch A for the whole squad and paid in two minutes.' },
    { venue: 'twin-turf', by: 'u-amina', stars: 4, day: -9, text: 'Good pitch. Parking fills up after 18:00 on Fridays.' },
    { venue: 'twin-turf', by: 'u-victor', stars: 4, day: -15, text: 'Changing rooms are small but clean. Samuel at the gate is helpful.' },
    { venue: 'destiny', by: 'u-joseph', stars: 5, day: -2, text: 'Proper full-size pitch. Perfect for our Sunday league games.' },
    { venue: 'destiny', by: 'u-paul', stars: 4, day: -11, text: 'Showers work, stand is a nice touch for spectators.' },
    { venue: 'triple-7', by: 'u-ali', stars: 5, day: -1, text: 'Open until midnight, which nobody else does around here. Café coffee after the game.' },
    { venue: 'triple-7', by: 'u-tony', stars: 4, day: -6, text: 'Pitch 3 is a bit worn near the goal but 1 and 2 are excellent.' }
  ],

  notifications: [
    { day: 0, at: '18:45', kind: 'code', text: 'Your match code for Twin Turf is ready', href: 'booking.html?id=KB-3141' },
    { day: 0, at: '12:10', kind: 'pay', text: 'Ian Kamau and Felix Odhiambo still owe their share for tonight', href: 'booking.html?id=KB-3141' },
    { day: 0, at: '09:30', kind: 'game', text: 'Sharon Atieno added you to After-work 7s. Pay KES 235 to keep your place', href: 'game.html?id=G-86' },
    { day: -1, at: '20:02', kind: 'team', text: 'Tony Gitau asked to join Syokimau Rangers', href: 'team.html?id=T-12' },
    { day: -2, at: '08:15', kind: 'tour', text: 'Registration for the Syokimau 7s Cup is open', href: 'tournament.html?id=TR-3' },
    { day: -3, at: '21:40', kind: 'review', text: 'How was Twin Turf? Leave a review', href: 'booking.html?id=KB-3098' },
    { day: -7, at: '14:05', kind: 'refund', text: 'KES 2,000 refunded to 0712 345 678 for your cancelled Triple 7 booking', href: 'booking.html?id=KB-3071' }
  ],

  /* Platform settings, from the platform_settings migration */
  settings: {
    feeTiers: [{ max: 99.99, fee: 10 }, { max: 999.99, fee: 20 }, { max: 1999.99, fee: 50 }, { max: null, fee: 100 }],
    refundTiers: [{ h: 24, pct: 100 }, { h: 12, pct: 90 }, { h: 6, pct: 80 }, { h: 2, pct: 75 }, { h: 0, pct: 70 }],
    walkInRefund: 100, joinWindow: 15, payWindow: 5, decisionGrace: 10, maxPerSide: 40,
    codeShowBefore: 15, codeEntryAfter: 30, payoutHold: 30
  },

  /* Platform money (admin). Paystack balance holds float + settling player money */
  finance: {
    balance: 186400, float: 120000, settling: 48200, owedOwners: 21300,
    week: [
      { d: -6, gross: 38400, fees: 1400 }, { d: -5, gross: 29600, fees: 1100 }, { d: -4, gross: 52800, fees: 1900 },
      { d: -3, gross: 44200, fees: 1600 }, { d: -2, gross: 61000, fees: 2200 }, { d: -1, gross: 57400, fees: 2000 }, { d: 0, gross: 33900, fees: 1300 }
    ],
    byVenue: [
      { venue: 'twin-turf', bookings: 46, gross: 128400, paidOut: 112600, held: 6000 },
      { venue: 'destiny', bookings: 14, gross: 84000, paidOut: 74000, held: 0 },
      { venue: 'triple-7', bookings: 39, gross: 92700, paidOut: 79300, held: 0 }
    ]
  }
};
