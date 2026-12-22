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
  mapEmbed:
    'https://www.openstreetmap.org/export/embed.html?bbox=120.93785%2C14.09521%2C120.94785%2C14.10521&layer=mapnik&marker=14.10021%2C120.94285',
  prices: { weekday: 2200, weekend: 2500, deposit: 1000, extraGuest: 200, towels: 50, parking: 500 },
  guests: { base: 2, max: 4 },
  checkIn: '2:00 PM',
  checkOut: '12:00 PM',
  stayHours: 22,
};

/** Rail bands for the home page, in scroll order. `id` is the section anchor. */
export const homeBands = [
  { id: 'top', label: 'Cloud line' },
  { id: 'suite', label: 'The suite' },
  { id: 'view', label: 'The view' },
  { id: 'on-site', label: 'On site' },
  { id: 'ground', label: 'Ground' },
  { id: 'guests', label: 'Guests' },
];

export const suiteBands = [
  { id: 'top', label: 'The suite' },
  { id: 'rooms', label: 'Rooms' },
  { id: 'included', label: 'Included' },
  { id: 'rules', label: 'House rules' },
  { id: 'prices', label: 'Prices' },
];

export const facts = [
  { term: 'Guests', detail: '1 to 2, up to 4' },
  { term: 'Beds', detail: 'Queen bed and a sofa bed' },
  { term: 'Check-in', detail: '2:00 PM' },
  { term: 'Stay', detail: '22 hours, out by noon' },
];

export const onSite = [
  { name: 'Indoor and outdoor pools', detail: 'Swim rain or shine.', where: 'Residence' },
  { name: 'Billiards and badminton', detail: 'Cue up a game, or grab a racket.', where: 'Residence' },
  { name: 'Tennis and basketball', detail: 'Courts a short walk away.', where: 'Residence' },
  { name: 'Wi-Fi', detail: 'Fast enough to work or stream.', where: 'Suite' },
  { name: 'Netflix and PS4', detail: 'Every streaming app is signed in. Controllers are on the shelf.', where: 'Suite' },
  { name: 'Kitchenette', detail: 'Light cooking in your own space.', where: 'Suite' },
  { name: '24/7 security', detail: 'Gated grounds, guarded round the clock.', where: 'Residence' },
  { name: 'Basement parking', detail: '₱500 a night when you book it. Hourly parking near the clubhouse.', where: 'Add-on' },
];

export const nearby = [
  { name: 'Robinsons Supermarket', detail: 'Groceries and dining', minutes: 2 },
  { name: 'Sky Ranch', detail: 'Rides and the Ferris wheel', minutes: 3 },
  { name: 'Starbucks Hiraya', detail: 'The big Tagaytay branch', minutes: 4 },
  { name: "Gerry's Grill", detail: 'Filipino grill favourites', minutes: 5 },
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
  'Access to the residence pools and courts',
];

export const rules = [
  'Check-in from 2:00 PM, check-out by 12:00 PM',
  'Standard stay is 22 hours',
  'Light cooking only',
  'No smoking or vaping inside the suite',
  'Up to 4 guests',
];

export const parkingNote =
  'Prefer not to reserve? Hourly parking is near the clubhouse: ₱30 for the first 3 hours, ₱10 an hour after, ₱20 for motorcycles, ₱200 overnight (1:30 to 6 AM) plus the parking fee.';
