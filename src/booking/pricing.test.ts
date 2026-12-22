// Golden test: the new pricing module must match the old js/script.js exactly.
// The legacy script runs in a VM with a stub DOM; its global `state` drives its own calc().
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  addDays, bookingPayload, calc, flatpickrDisableRanges, priceRows, rangeOverlapsBlocked,
  stayIncludesHoliday, type BlockedRange, type BookingInput,
} from './pricing';

const src = readFileSync(fileURLToPath(new URL('./__legacy__/script.legacy.js', import.meta.url)), 'utf8');
const ctx: Record<string, unknown> = {
  document: { addEventListener() {}, getElementById() { return null; } },
  window: {},
  console,
  fetch: () => Promise.reject(new Error('no network in tests')),
};
vm.createContext(ctx);
// `var` declarations become context properties; expose the functions the tests call.
vm.runInContext(src + '\n;globalThis.__legacy = { state, calc, priceRowsHtml, addDays, rangeOverlapsBlocked, flatpickrDisableRanges, stayIncludesHoliday, setBlocked: (b) => { blockedRanges = b; } };', ctx);
const legacy = (ctx as { __legacy: any }).__legacy;

function legacyCalc(input: BookingInput) {
  legacy.state.checkin = input.checkin;
  legacy.state.checkout = input.checkout;
  legacy.state.guests = input.guests;
  // The old form had one flat ₱50 towels add-on: the same price as one extra towel.
  legacy.state.addons = { towels: input.addons.extraTowels > 0, parking: input.addons.parking };
  legacy.state.promoApplied = input.promo ? { ...input.promo } : null;
  return { quote: legacy.calc(), rowsHtml: legacy.priceRowsHtml(legacy.calc()) };
}

const rowsToText = (html: string) =>
  [...html.matchAll(/<span>(.*?)<\/span><span>(.*?)<\/span>/g)].map((m) => `${m[1] === 'Towels' ? 'Extra towels · 1' : m[1]}|${m[2]}`);

// Cases: weekday/weekend boundaries, 1 to 9 nights, guests 1 to 4, add-ons, promos.
const starts = ['2026-01-05', '2026-01-08', '2026-01-09', '2026-01-10', '2026-12-24', '2026-12-30', '2027-02-26'];
const cases: BookingInput[] = [];
for (const checkin of starts) {
  for (const nights of [1, 2, 3, 6, 9]) {
    for (const guests of [1, 2, 3, 4]) {
      for (const [extraTowels, parking] of [[0, false], [1, false], [0, true], [1, true]] as const) {
        for (const promo of [null, { code: 'TEST10', percent: 10 }, { code: 'HALF', percent: 50 }, { code: 'FREE', percent: 100 }]) {
          cases.push({ checkin, checkout: addDays(checkin, nights), guests, addons: { extraTowels, parking }, promo });
        }
      }
    }
  }
}
// Invalid inputs
cases.push({ checkin: '', checkout: '', guests: 1, addons: { extraTowels: 0, parking: false }, promo: null });
cases.push({ checkin: '2026-03-10', checkout: '2026-03-10', guests: 2, addons: { extraTowels: 1, parking: true }, promo: null });
cases.push({ checkin: '2026-03-10', checkout: '2026-03-08', guests: 2, addons: { extraTowels: 0, parking: false }, promo: null });

describe('calc() matches the legacy script', () => {
  it(`covers ${cases.length} cases`, () => {
    for (const input of cases) {
      const old = legacyCalc(input);
      const next = calc(input);
      expect({ ...next }, JSON.stringify(input)).toEqual({ ...old.quote });
      expect(priceRows(next, input.guests).map((r) => `${r.label}|${r.value}`), JSON.stringify(input))
        .toEqual(rowsToText(old.rowsHtml));
    }
  });
});

describe('availability helpers match the legacy script', () => {
  const blocked: BlockedRange[] = [
    { start: '2026-02-10', end: '2026-02-12', source: 'Airbnb' },
    { start: '2026-02-20', end: '2026-02-21', source: 'Manual' },
  ];
  it('overlap checks', () => {
    legacy.setBlocked(blocked);
    const probes = [
      ['2026-02-08', '2026-02-10'], ['2026-02-09', '2026-02-11'], ['2026-02-11', '2026-02-12'],
      ['2026-02-12', '2026-02-14'], ['2026-02-19', '2026-02-20'], ['2026-02-19', '2026-02-22'],
    ];
    for (const [a, b] of probes) expect(rangeOverlapsBlocked(blocked, a, b)).toBe(legacy.rangeOverlapsBlocked(a, b));
    expect(flatpickrDisableRanges(blocked)).toEqual(JSON.parse(JSON.stringify(legacy.flatpickrDisableRanges())));
  });
  it('holiday check', () => {
    for (const d of ['2026-12-23', '2026-12-29', '2026-06-10', '2026-04-01']) {
      expect(stayIncludesHoliday(d, 3)).toBe(legacy.stayIncludesHoliday(d, 3));
    }
  });
});

describe('payload keeps the legacy field names', () => {
  it('has the exact keys the Worker and Formspree expect', () => {
    const q = calc({ checkin: '2026-03-06', checkout: '2026-03-08', guests: 3, addons: { extraTowels: 1, parking: false }, promo: { code: 'X', percent: 10 } });
    const p = bookingPayload({ name: 'A', email: 'a@b.co', phone: '0917', fbName: 'A', checkin: '2026-03-06', checkout: '2026-03-08', guests: 3, addons: { extraTowels: 1, parking: false }, payMethod: 'gcash', refNo: '1' }, q);
    expect(Object.keys(p)).toEqual([
      'name', 'email', 'phone', 'facebook_name', 'checkin', 'checkout', 'nights', 'guests', 'towels', 'extra_towels', 'parking',
      'promo_code', 'promo_discount', 'total', 'total_raw', 'deposit_paid', 'balance_due_at_checkin', 'payment_method', 'gcash_reference',
    ]);
    expect(p.total_raw).toBe(q.total);
  });
});
