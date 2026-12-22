// All site content in one place. Facts come from the previous live site and the owner.
// Copy rules (DESIGN.md): no em dashes, sentence case, copy must match the photos.

export const site = {
  name: 'Home of France',
  url: 'https://hofstaycation.com',
  description:
    'Studio staycation on the 21st floor of SMDC Wind Residences, Tagaytay. Wi-Fi, Netflix and PS4. From ₱2,200 a night; book direct with a ₱1,000 GCash deposit.',
  building: 'SMDC Wind Residences',
  city: 'Tagaytay City',
  province: 'Cavite',
  country: 'PH',
  floor: 21,
  floorLabel: '21st',
  geo: { lat: 14.10021, lng: 120.94285 },
  facebook: 'https://www.facebook.com/homeoffrance?mibextid=LQQJ4d',
  facebookLabel: 'facebook.com/homeoffrance',
  directions:
    'https://www.google.com/maps/search/?api=1&query=Home+of+France+Staycation+-+SMDC+Wind+Residences%2C+Tagaytay+City%2C+Cavite%2C+Philippines',
  prices: { weekday: 2200, weekend: 2500, holiday: 2900, peak: 3600, deposit: 1000, extraGuest: 200, towel: 50, parking: 500, pool: 150, poolHoliday: 300 },
  guests: { base: 2, max: 4 },
  checkIn: '2:00 PM',
  checkOut: '12:00 PM',
  stayHours: 22,
};

/** Shown wherever a guest is about to pay the deposit. */
export const depositRules =
  'The deposit is not refunded if you cancel or do not arrive. If you need to change your dates, message us on Facebook. If the new dates are free, your deposit moves with you.';

/** Rail bands for the home page, in scroll order. `id` is the section anchor. */
export const homeBands = [
  { id: 'top', label: 'Cloud line' },
  { id: 'suite', label: 'The suite' },
  { id: 'view', label: 'The view' },
  { id: 'on-site', label: 'On site' },
  { id: 'ground', label: 'Ground' },
  { id: 'guests', label: 'Guests' },
  { id: 'footer', label: 'Come up' },
];

export const suiteBands = [
  { id: 'top', label: 'The suite' },
  { id: 'rooms', label: 'Photos' },
  { id: 'included', label: 'Included' },
  { id: 'rules', label: 'House rules' },
  { id: 'prices', label: 'Prices' },
  { id: 'footer', label: 'Come up' },
];

export const facts = [
  { term: 'Guests', detail: '1 to 2, up to 4' },
  { term: 'Beds', detail: 'Queen bed and a sofa bed' },
  { term: 'Check-in', detail: '2:00 PM' },
  { term: 'Stay', detail: '22 hours, out by noon' },
];

/** Grouped by where the lift stops: the suite, then everything under it. */
export const onSite = [
  {
    level: '21F',
    where: 'In the suite',
    items: [
      { name: 'Wi-Fi', detail: 'Fast enough to work or stream.' },
      { name: 'Netflix and PS4', detail: 'Every streaming app is signed in. The controllers are on the stand under the TV.' },
      { name: 'Kitchenette', detail: 'Light cooking in your own space.' },
    ],
  },
  {
    level: 'Below',
    where: 'In the residence',
    items: [
      { name: 'Indoor and outdoor pools', detail: '₱150 a person, ₱300 on holidays. The indoor pool is closed on Thursdays.' },
      { name: 'Billiards and badminton', detail: 'Cue up a game, or grab a racket.' },
      { name: 'Tennis and basketball', detail: 'Courts a short walk away.' },
      { name: '24/7 security', detail: 'Gated grounds, guarded round the clock.' },
      { name: 'Basement parking', detail: '₱500 a night when you book it. Hourly parking near the clubhouse.' },
    ],
  },
];

export const nearby = [
  { name: 'Robinsons Supermarket', detail: 'Groceries and dining', minutes: 2 },
  { name: 'Sky Ranch', detail: 'Rides and the Ferris wheel', minutes: 3 },
  { name: 'Starbucks Hiraya', detail: 'The big Tagaytay branch', minutes: 4 },
  { name: 'Gerry’s Grill', detail: 'Filipino grill favourites', minutes: 5 },
  { name: 'Bag of Beans', detail: 'Garden café', minutes: 6 },
];

export const reviews = [
  {
    quote:
      'Very relaxing, comfortable, really safe and awesome. Very homey, very neat and clean, lots of amenities like Netflix, PS4, board games, fast internet connection and a unit with a picturesque view.',
    name: 'Imee Gomez-Baybay',
    lang: 'en',
  },
  {
    quote:
      'The room was spotless and neatly organized. They even had a PS4 that my son enjoyed, along with a Netflix account that can be used for the TV.',
    name: 'Anne Palacio',
    lang: 'en',
  },
  {
    quote: 'Sobrang nakakarelax mag-stay dito. No hassle rin katransact yung owner. Super nag-enjoy talaga kami ng hubby ko.',
    name: 'Robie Nelle Angcanan Perez',
    lang: 'tl',
  },
];

export const included = [
  'Queen bed and a sofa bed for two more',
  'Smart TV with Netflix and other apps, signed in',
  'PS4 and controllers',
  'Wi-Fi',
  'Kitchenette for light cooking',
  'Board games',
  'Two towels',
  'Access to the residence courts',
];

export const rules = [
  'Light cooking only',
  'No smoking or vaping inside the suite',
  'Up to 4 guests',
];

export const parkingNote =
  'Prefer not to reserve? Hourly parking is near the clubhouse: ₱30 for the first 3 hours, ₱10 an hour after, ₱20 for motorcycles, ₱200 overnight (1:30 to 6 AM) plus the parking fee.';
