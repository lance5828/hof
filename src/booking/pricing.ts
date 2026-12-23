// Pure booking maths, ported 1:1 from the old js/script.js (calc, priceRowsHtml, availability
// helpers). No DOM here, so it is unit-tested against the old implementation in pricing.test.ts.
// These figures are for display only: the Worker re-prices the booking on submit.

export const DEPOSIT_AMOUNT = 1000; // flat deposit collected at booking; remainder due at check-in
export const MAX_GUESTS = 4;
export const RATE_WEEKDAY = 2200;
export const RATE_WEEKEND = 2500; // Friday and Saturday nights
export const MULTI_NIGHT_DISCOUNT = 100; // per night, stays of 2+ nights
export const EXTRA_GUEST_RATE = 200; // per guest above 2, per night
export const EXTRA_TOWEL = 50; // each, per stay; the first two towels are free
export const MAX_EXTRA_TOWELS = 10; // form limit, the Worker uses the same one
export const PARKING_PER_NIGHT = 500;

// Holiday and peak nights, named by check-in date. They have a fixed rate, whatever the weekday,
// and no multi-night discount. The Worker has its own copy: change both. Add 2028 dates when
// the 2028 holidays are proclaimed.
export const RATE_HOLIDAY = 2900;
export const RATE_PEAK = 3600;
export const HOLIDAY_NIGHTS = [
  '2026-12-30',
  '2027-02-13', '2027-03-24', '2027-03-25', '2027-04-08', '2027-04-09', '2027-04-10',
  '2027-08-28', '2027-08-29', '2027-10-29', '2027-10-30', '2027-10-31', '2027-11-01',
  '2027-12-26', '2027-12-27', '2027-12-28', '2027-12-29', '2028-01-01',
];
export const PEAK_NIGHTS = [
  '2026-12-24', '2026-12-31',
  '2027-03-26', '2027-03-27', '2027-12-23', '2027-12-24', '2027-12-25', '2027-12-30', '2027-12-31',
];

export type Promo = { code: string; percent: number };
export type BlockedRange = { start: string; end: string; source?: string }; // end = checkout day, exclusive

export type BookingInput = {
  checkin: string;
  checkout: string;
  guests: number;
  addons: { extraTowels: number; parking: boolean };
  promo: Promo | null;
};

export type Quote = {
  nights: number;
  room: number;
  discount: number;
  extraGuest: number;
  towels: number;
  parking: number;
  promoCode: string;
  promoPercent: number;
  promoDiscount: number;
  total: number;
  deposit: number;
  balance: number;
  valid: boolean;
  guests?: number;
  holidayRate?: boolean; // only set when a night uses the holiday or peak rate
};

export function peso(n: number) {
  return '₱' + n.toLocaleString('en-PH');
}

// Formats a Date using its LOCAL calendar fields. toISOString() converts to UTC first,
// which silently shifts the date by a day in positive-UTC-offset timezones.
export function toLocalDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(dateStr: string, n: number) {
  const d = new Date(dateStr + 'T00:00');
  d.setDate(d.getDate() + n);
  return toLocalDateStr(d);
}

/** True if any night in [checkin, checkout) overlaps a blocked range. */
export function rangeOverlapsBlocked(blocked: BlockedRange[], checkin: string, checkout: string) {
  const a = new Date(checkin + 'T00:00');
  const b = new Date(checkout + 'T00:00');
  return blocked.some((r) => {
    const rs = new Date(r.start + 'T00:00');
    const re = new Date(r.end + 'T00:00');
    return a < re && b > rs;
  });
}

/** A guest can arrive on a day whose night is free. */
export function canCheckIn(blocked: BlockedRange[], date: string) {
  return !rangeOverlapsBlocked(blocked, date, addDays(date, 1));
}

/**
 * A guest does not sleep on the check-out day, so it may be a booked one: only the nights
 * before it must be free. With no check-in chosen yet, offer days whose night before is free.
 */
export function canCheckOut(blocked: BlockedRange[], checkin: string, date: string) {
  if (!checkin) return canCheckIn(blocked, addDays(date, -1));
  return date > checkin && !rangeOverlapsBlocked(blocked, checkin, date);
}

/** Flatpickr's range "to" is inclusive, so subtract a day from the exclusive checkout day. */
export function flatpickrDisableRanges(blocked: BlockedRange[]) {
  return blocked.map((r) => ({ from: r.start, to: addDays(r.end, -1) }));
}

// Official Philippine regular + special non-working holidays for 2026, per Proclamation 1006.
// Eid'l Fitr and Eid'l Adha aren't included yet: those are proclaimed closer to their lunar
// dates each year. This list needs a yearly refresh once the next year's proclamation is out.
export const PH_HOLIDAYS = [
  '2026-01-01', // New Year's Day
  '2026-02-17', // Chinese New Year
  '2026-04-02', // Maundy Thursday
  '2026-04-03', // Good Friday
  '2026-04-04', // Black Saturday
  '2026-04-09', // Araw ng Kagitingan
  '2026-05-01', // Labor Day
  '2026-06-12', // Independence Day
  '2026-08-21', // Ninoy Aquino Day
  '2026-08-31', // National Heroes Day
  '2026-11-01', // All Saints' Day
  '2026-11-02', // All Souls' Day
  '2026-11-30', // Bonifacio Day
  '2026-12-08', // Feast of the Immaculate Conception
  '2026-12-24', // Christmas Eve
  '2026-12-25', // Christmas Day
  '2026-12-30', // Rizal Day
  '2026-12-31', // Last Day of the Year
];

export const isPHHoliday = (dateStr: string) => PH_HOLIDAYS.includes(dateStr);

// True if any night of the stay falls on a PH holiday. Currently unused (the pool add-on that
// priced off it was removed) but kept for future holiday rates.
export function stayIncludesHoliday(checkin: string, nights: number) {
  const d = new Date(checkin + 'T00:00');
  for (let i = 0; i < nights; i++) {
    const cur = new Date(d);
    cur.setDate(d.getDate() + i);
    if (isPHHoliday(toLocalDateStr(cur))) return true;
  }
  return false;
}

const EMPTY: Quote = {
  nights: 0, room: 0, discount: 0, extraGuest: 0, towels: 0, parking: 0,
  promoCode: '', promoPercent: 0, promoDiscount: 0, total: 0, deposit: 0, balance: 0, valid: false,
};

export function calc(input: BookingInput): Quote {
  if (!input.checkin || !input.checkout) return { ...EMPTY };
  const a = new Date(input.checkin + 'T00:00');
  const b = new Date(input.checkout + 'T00:00');
  const nights = Math.round((b.getTime() - a.getTime()) / 86400000);
  if (!(nights > 0)) return { ...EMPTY };

  const guests = input.guests;
  let room = 0;
  let specialNights = 0;
  for (let i = 0; i < nights; i++) {
    const d = new Date(a);
    d.setDate(a.getDate() + i);
    const day = d.getDay(); // 5 = Fri, 6 = Sat
    const date = toLocalDateStr(d);
    const special = PEAK_NIGHTS.includes(date) ? RATE_PEAK : HOLIDAY_NIGHTS.includes(date) ? RATE_HOLIDAY : 0;
    if (special) specialNights++;
    room += special || (day === 5 || day === 6 ? RATE_WEEKEND : RATE_WEEKDAY);
  }
  const discount = nights > 1 ? MULTI_NIGHT_DISCOUNT * (nights - specialNights) : 0;
  const extraGuest = Math.max(0, guests - 2) * EXTRA_GUEST_RATE * nights;
  const towels = input.addons.extraTowels * EXTRA_TOWEL;
  const parking = input.addons.parking ? PARKING_PER_NIGHT * nights : 0;
  let total = room - discount + extraGuest + towels + parking;

  const promo = input.promo;
  const promoDiscount = promo ? Math.round((total * promo.percent) / 100) : 0;
  total -= promoDiscount;

  const deposit = Math.min(DEPOSIT_AMOUNT, total);
  const balance = total - deposit;
  return {
    nights, room, discount, extraGuest, towels, parking,
    promoCode: promo ? promo.code : '', promoPercent: promo ? promo.percent : 0, promoDiscount,
    total, deposit, balance, valid: true, guests,
    ...(specialNights ? { holidayRate: true } : {}),
  };
}

export type PriceRow = { label: string; value: string; tone?: 'accent' | 'total' | 'deposit' | 'muted' };

/** The single source of truth for the price breakdown, shown on the details and payment steps. */
export function priceRows(c: Quote, guests: number): PriceRow[] {
  if (!c.valid) return [];
  const nightsWord = c.nights > 1 ? ' nights' : ' night';
  const rows: PriceRow[] = [{ label: `Room · ${c.nights}${nightsWord}${c.holidayRate ? ' (holiday rate)' : ''}`, value: peso(c.room) }];
  if (c.discount > 0) rows.push({ label: 'Multi-night discount', value: '−' + peso(c.discount), tone: 'accent' });
  if (c.extraGuest > 0) {
    rows.push({ label: `Extra guests · ${Math.max(0, guests - 2)} × ${c.nights}${nightsWord}`, value: '+' + peso(c.extraGuest) });
  }
  if (c.towels > 0) rows.push({ label: `Extra towels · ${c.towels / EXTRA_TOWEL}`, value: '+' + peso(c.towels) });
  if (c.parking > 0) rows.push({ label: `Basement parking · ${c.nights}${nightsWord}`, value: '+' + peso(c.parking) });
  if (c.promoDiscount > 0) {
    rows.push({ label: `Promo · ${c.promoCode} (${c.promoPercent}% off)`, value: '−' + peso(c.promoDiscount), tone: 'accent' });
  }
  rows.push({ label: 'Total', value: peso(c.total), tone: 'total' });
  rows.push({ label: 'Deposit due now', value: peso(c.deposit), tone: 'deposit' });
  rows.push({ label: 'Balance at check-in', value: peso(c.balance), tone: 'muted' });
  return rows;
}

/** The payload sent to Formspree and the Telegram Worker. Existing field names must not change. */
export function bookingPayload(
  s: { name: string; email: string; phone: string; fbName: string; checkin: string; checkout: string; guests: number; addons: { extraTowels: number; parking: boolean }; payMethod: string; refNo: string },
  c: Quote,
) {
  return {
    name: s.name,
    email: s.email,
    phone: s.phone,
    facebook_name: s.fbName,
    checkin: s.checkin,
    checkout: s.checkout,
    nights: c.nights,
    guests: s.guests,
    towels: s.addons.extraTowels > 0 ? 'yes' : 'no',
    extra_towels: s.addons.extraTowels,
    parking: s.addons.parking ? 'yes' : 'no',
    promo_code: c.promoCode || 'none',
    promo_discount: c.promoDiscount > 0 ? peso(c.promoDiscount) : 'none',
    total: peso(c.total),
    total_raw: c.total, // unformatted, so the Worker can compare against its own pricing
    deposit_paid: peso(c.deposit),
    balance_due_at_checkin: peso(c.balance),
    payment_method: s.payMethod,
    gcash_reference: s.refNo,
  };
}
