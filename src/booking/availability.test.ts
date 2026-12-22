import { describe, expect, it } from 'vitest';
import { canCheckIn, canCheckOut, type BlockedRange } from './pricing';

const b = (start: string, end: string): BlockedRange => ({ start, end, source: 'test' });
// Shaped like the real data: back to back, duplicate, overlapping and zero-night blocks.
const blocked = [
  b('2026-12-28', '2026-12-29'), b('2026-12-28', '2026-12-28'), b('2026-12-29', '2026-12-30'),
  b('2026-12-31', '2027-01-03'), b('2026-12-31', '2027-01-01'), b('2027-01-01', '2027-01-02'),
  b('2027-01-10', '2027-01-10'),
];

describe('which dates the calendar offers', () => {
  it('lets a guest leave on the day the next booking starts', () => {
    expect(canCheckIn(blocked, '2026-12-30')).toBe(true);
    expect(canCheckOut(blocked, '2026-12-30', '2026-12-31')).toBe(true);
  });
  it('never offers a stay that includes a booked night', () => {
    expect(canCheckOut(blocked, '2026-12-30', '2027-01-01')).toBe(false);
    expect(canCheckOut(blocked, '2026-12-30', '2027-01-05')).toBe(false); // jumps the whole block
    expect(canCheckOut(blocked, '2026-12-27', '2026-12-29')).toBe(false);
  });
  it('refuses check-in on a booked night, and allows it on a departure day', () => {
    for (const d of ['2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01', '2027-01-02']) {
      expect(canCheckIn(blocked, d), d).toBe(false);
    }
    expect(canCheckIn(blocked, '2027-01-03')).toBe(true);
  });
  it('needs check-out after check-in', () => {
    expect(canCheckOut(blocked, '2027-01-05', '2027-01-05')).toBe(false);
    expect(canCheckOut(blocked, '2027-01-05', '2027-01-04')).toBe(false);
  });
  it('before check-in is chosen, offers days whose night before is free', () => {
    expect(canCheckOut(blocked, '', '2026-12-31')).toBe(true);
    expect(canCheckOut(blocked, '', '2027-01-01')).toBe(false);
  });
  it('treats a zero-night block as booking no night of its own', () => {
    expect(canCheckIn(blocked, '2027-01-10')).toBe(true);
    // Unchanged: a stay running across it is still refused, as the check before payment does.
    expect(canCheckOut(blocked, '2027-01-09', '2027-01-11')).toBe(false);
  });
});
