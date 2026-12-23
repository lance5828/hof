// The Worker re-prices every booking. These run the real Worker with a fake Telegram and
// check that it agrees with the form, so a price change can't be made in one place only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../worker/telegram-notify.js';
import { addDays, bookingPayload, calc, MAX_EXTRA_TOWELS, peso } from './pricing';

const env = { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: 'c', PROMO_CODES: '[{"code":"TEST10","percent":10}]' };

async function send(data: Record<string, unknown>) {
  const sent: string[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body).text);
    return new Response('{}');
  });
  const res = await worker.fetch(new Request('https://worker.test/', { method: 'POST', body: JSON.stringify(data) }), env);
  expect(res.status).toBe(200);
  return { alert: sent[0], guest: sent[1] };
}

function booking(extraTowels: number, nights = 2, guests = 3, parking = true, promo: { code: string; percent: number } | null = null) {
  const s = {
    name: 'Test Guest', email: 'guest@example.com', phone: '09170000000', fbName: 'Test', checkin: '2027-01-07', checkout: addDays('2027-01-07', nights),
    guests, addons: { extraTowels, parking }, payMethod: 'gcash', refNo: '1',
  };
  const q = calc({ ...s, promo });
  return { q, data: bookingPayload(s, q) as Record<string, unknown> };
}

afterEach(() => vi.unstubAllGlobals());

describe('the Worker and the form agree on the price', () => {
  it('for every towel count, stay length, guest count, parking and promo', async () => {
    for (const towels of [0, 1, 2, 5, MAX_EXTRA_TOWELS]) {
      for (const nights of [1, 3]) for (const guests of [1, 4]) for (const parking of [true, false]) {
        for (const promo of [null, { code: 'TEST10', percent: 10 }]) {
          const { q, data } = booking(towels, nights, guests, parking, promo);
          const { alert } = await send(data);
          expect(alert).not.toContain('PRICE MISMATCH');
          expect(alert).toContain('Total: ' + peso(q.total));
        }
      }
    }
  });
  it('on holiday and peak nights', async () => {
    for (const checkin of ['2026-12-24', '2026-12-30', '2026-12-31', '2027-02-12', '2027-03-23', '2027-12-22', '2027-12-31']) {
      for (const nights of [1, 4, 11]) {
        const s = {
          name: 'Test Guest', email: 'guest@example.com', phone: '09170000000', fbName: 'Test', checkin, checkout: addDays(checkin, nights),
          guests: 3, addons: { extraTowels: 0, parking: false }, payMethod: 'gcash', refNo: '1',
        };
        const q = calc({ ...s, promo: null });
        const { alert } = await send(bookingPayload(s, q) as Record<string, unknown>);
        expect(alert, checkin + ' ' + nights).not.toContain('PRICE MISMATCH');
        expect(alert).toContain('Total: ' + peso(q.total));
      }
    }
  });
  it('charges ₱50 for each extra towel and names the count for the guest', async () => {
    expect(booking(3).q.total - booking(0).q.total).toBe(150);
    expect((await send(booking(3).data)).guest).toContain('3 extra towels');
    expect((await send(booking(0).data)).guest).not.toContain('towel');
  });
  it('still accepts the old form, which sends no count', async () => {
    const { data } = booking(1);
    delete data.extra_towels;
    expect((await send(data)).alert).not.toContain('PRICE MISMATCH');
  });
  it('flags a tampered total', async () => {
    const { data } = booking(2);
    expect((await send({ ...data, total_raw: 1 })).alert).toContain('PRICE MISMATCH');
  });
});
