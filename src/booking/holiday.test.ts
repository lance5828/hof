import { describe, expect, it } from 'vitest';
import { addDays, calc, priceRows } from './pricing';

const stay = (checkin: string, nights = 1, guests = 2) =>
  calc({ checkin, checkout: addDays(checkin, nights), guests, addons: { extraTowels: 0, parking: false }, promo: null });

// The dates approved on 22 December 2026, written out again so a typo in either copy shows.
const HOLIDAY = ['2026-12-30', '2027-02-13', '2027-03-24', '2027-03-25', '2027-04-08', '2027-04-09', '2027-04-10',
  '2027-08-28', '2027-08-29', '2027-10-29', '2027-10-30', '2027-10-31', '2027-11-01',
  '2027-12-26', '2027-12-27', '2027-12-28', '2027-12-29', '2028-01-01'];
const PEAK = ['2026-12-24', '2026-12-31', '2027-03-26', '2027-03-27', '2027-12-23', '2027-12-24', '2027-12-25', '2027-12-30', '2027-12-31'];

describe('holiday and peak nights', () => {
  it('charges ₱2,900 on every holiday night', () => {
    for (const d of HOLIDAY) expect(stay(d).room, d).toBe(2900);
  });
  it('charges ₱3,600 on every peak night', () => {
    for (const d of PEAK) expect(stay(d).room, d).toBe(3600);
  });
  it('leaves the nights around them alone', () => {
    expect(stay('2027-01-07').room).toBe(2200); // Thursday
    expect(stay('2027-02-12').room).toBe(2500); // Friday
    expect(stay('2027-03-23').room).toBe(2200);
    expect(stay('2027-03-28').room).toBe(2200);
  });
  it('takes the multi-night discount off ordinary nights only', () => {
    // 23 Mar ordinary, 24 holiday, 25 holiday, 26 peak
    const q = stay('2027-03-23', 4);
    expect(q.room).toBe(2200 + 2900 + 2900 + 3600);
    expect(q.discount).toBe(100);
    expect(stay('2027-12-23', 2).discount).toBe(0);
  });
  it('still charges extra guests ₱200 a night', () => {
    expect(stay('2027-12-30', 2, 4).extraGuest).toBe(800);
  });
  it('tells the guest the price includes holiday rates', () => {
    expect(priceRows(stay('2027-03-26'), 2)[0].label).toBe('Room · 1 night (holiday rate)');
    expect(priceRows(stay('2027-01-07'), 2)[0].label).toBe('Room · 1 night');
  });
});
