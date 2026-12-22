// Runs the whole calendar sync against made-up feeds. Nothing here reaches Telegram
// or a real calendar: feeds and the message sender are passed in, and any stray
// network call throws.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sync from './sync-calendar.cjs';

const BDC = 'Booking.com', AIR = 'Airbnb', AGO = 'Agoda', GCAL = 'Facebook Messenger';
const block = (source, start, end) => ({ start, end, source });
const compact = (iso) => iso.replaceAll('-', '');
const feed = (blocks) => ['BEGIN:VCALENDAR',
  ...blocks.flatMap((b) => ['BEGIN:VEVENT', 'DTSTART;VALUE=DATE:' + compact(b.start), 'DTEND;VALUE=DATE:' + compact(b.end), 'END:VEVENT']),
  'END:VCALENDAR'].join('\r\n');

let dir, outPath, manualPath;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hof-sync-'));
  outPath = join(dir, 'synced-blocks.json');
  manualPath = join(dir, 'manual-blocks.json');
  vi.stubGlobal('fetch', () => { throw new Error('tests must not use the network'); });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); rmSync(dir, { recursive: true, force: true }); });

const saved = () => JSON.parse(readFileSync(outPath, 'utf8'));
const save = (data) => writeFileSync(outPath, JSON.stringify(data));

// `down` lists channels whose feed fails, `unset` those with no calendar link. Returns the Telegram messages sent.
async function syncOnce(current, { at = '2026-12-16T12:00:00Z', down = [], unset = [], raw = {}, sendOk = true } = {}) {
  const sent = [];
  await sync.run({
    sources: [AIR, BDC, AGO, GCAL].map((name) => ({ name, url: unset.includes(name) ? '' : name })),
    fetchIcs: async (name) => {
      if (down.includes(name)) throw new Error('secret-url failed');
      return raw[name] ?? feed(current.filter((b) => b.source === name));
    },
    send: async (text) => { sent.push(text); return sendOk; },
    now: new Date(at), outPath, manualPath,
  });
  return sent;
}
async function change(before, after, opts) {
  save({ blocks: before });
  return syncOnce(after, opts);
}

describe('booking alerts', () => {
  test('a genuine cancellation says the dates are open again', async () => {
    const sent = await change([block(BDC, '2026-12-25', '2026-12-26')], []);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Booking.com dates freed up');
    expect(sent[0]).toContain('Fri, Dec 25, 2026 → Sat, Dec 26, 2026 (1 night)');
  });

  test('a new booking is announced', async () => {
    const sent = await change([], [block(BDC, '2026-12-25', '2026-12-26')]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('New Booking.com booking');
  });

  test('a booking on dates another channel already holds is still announced', async () => {
    const held = block(GCAL, '2026-12-25', '2026-12-26');
    const sent = await change([held], [held, block(BDC, '2026-12-25', '2026-12-26')]);
    expect(sent[0]).toContain('New Booking.com booking');
  });

  // 18 Dec 2026, commit 7e00ac0
  test('dates still held by Google Calendar are not called freed up', async () => {
    const sent = await change([block(BDC, '2026-12-25', '2026-12-26')], [block(GCAL, '2026-12-25', '2026-12-26')]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain('freed up');
    expect(sent[0]).not.toContain('open again');
    expect(sent[0]).toContain('still blocked');
    expect(sent[0]).toContain('your Google Calendar');
    expect(sent[0]).toContain('If the guest cancelled');
  });

  // 16 Dec 2026, commit fb32183
  test('a stay shrinking behind a Google Calendar entry is neither freed up nor a new booking', async () => {
    const sent = await change([block(BDC, '2026-12-31', '2027-01-02')],
      [block(BDC, '2027-01-01', '2027-01-02'), block(GCAL, '2026-12-31', '2027-01-01')]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('still blocked');
    expect(sent[0]).toContain('Thu, Dec 31, 2026 → Fri, Jan 1, 2027 (1 night)');
  });

  // 17 Dec 2026, commit 950cd86
  test('cover from a calendar entry that grew in the same run counts', async () => {
    const sent = await change([block(BDC, '2027-01-01', '2027-01-02'), block(GCAL, '2026-12-31', '2027-01-01')],
      [block(GCAL, '2026-12-31', '2027-01-03')]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain('freed up');
  });

  test('partial cover frees only the uncovered nights', async () => {
    const sent = await change([block(BDC, '2026-12-20', '2026-12-24')], [block(GCAL, '2026-12-21', '2026-12-22')]);
    expect(sent).toHaveLength(1);
    const [freed, held] = sent[0].split('Still blocked');
    expect(freed).toContain('freed up');
    expect(freed).toContain('Sun, Dec 20, 2026 → Mon, Dec 21, 2026 (1 night)');
    expect(freed).toContain('Tue, Dec 22, 2026 → Thu, Dec 24, 2026 (2 nights)');
    expect(freed).not.toContain('Mon, Dec 21, 2026 → Tue');
    expect(held).toContain('Mon, Dec 21, 2026 → Tue, Dec 22, 2026 (1 night)');
  });

  test('a shortened booking frees only the dropped night', async () => {
    const sent = await change([block(BDC, '2026-12-20', '2026-12-23')], [block(BDC, '2026-12-20', '2026-12-22')]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Tue, Dec 22, 2026 → Wed, Dec 23, 2026 (1 night)');
  });

  test('an extended booking is announced without a freed up message', async () => {
    const sent = await change([block(BDC, '2026-12-20', '2026-12-22')], [block(BDC, '2026-12-20', '2026-12-23')]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('New Booking.com booking');
  });

  test('a zero-night calendar entry does not count as cover, as on the website', async () => {
    const sent = await change([block(BDC, '2026-12-24', '2026-12-25')], [block(GCAL, '2026-12-24', '2026-12-24')]);
    expect(sent[0]).toContain('freed up');
  });

  test('dates kept for a channel that is down count as cover', async () => {
    const sent = await change([block(BDC, '2026-12-25', '2026-12-26'), block(GCAL, '2026-12-25', '2026-12-26')], [], { down: [GCAL] });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('still blocked');
  });

  test('dates in the website manual block list count as cover', async () => {
    writeFileSync(manualPath, JSON.stringify({ blocks: [{ start: '2026-12-25', end: '2026-12-26' }] }));
    const sent = await change([block(BDC, '2026-12-25', '2026-12-26')], []);
    expect(sent[0]).toContain('still blocked');
  });

  test('nights already past are not reported as open', async () => {
    const sent = await change([block(BDC, '2026-12-14', '2026-12-18')], []);
    expect(sent[0]).toContain('Wed, Dec 16, 2026 → Fri, Dec 18, 2026 (2 nights)');
    expect(sent[0]).not.toContain('Dec 14');
  });

  // Airbnb closes the single night one year ahead, and it moves every day (13-22 Dec 2026).
  test("Airbnb's rolling one-year edge is never reported", async () => {
    const edge = block(AIR, '2027-12-16', '2027-12-17');
    expect(await change([], [edge])).toEqual([]);
    expect(await change([edge], [], { at: '2026-12-16T21:30:00Z' })).toEqual([]);
  });
});

describe('a channel that stops responding', () => {
  const booked = [block(AGO, '2026-12-25', '2026-12-26')];
  const at = (hhmm, day = 16) => ({ at: `2026-12-${day}T${hhmm}:00Z`, down: [AGO] });

  test('keeps its last known dates blocked', async () => {
    await change(booked, [], at('00:00'));
    expect(saved().blocks).toEqual(booked);
  });

  test('is reported once after two hours, then daily, then when it recovers', async () => {
    save({ blocks: booked });
    expect(await syncOnce([], at('00:00'))).toEqual([]);
    expect(await syncOnce([], at('01:30'))).toEqual([]);
    const first = await syncOnce([], at('02:00'));
    expect(first).toHaveLength(1);
    expect(first[0]).toContain('Agoda');
    expect(first[0]).toContain('not syncing');
    expect(await syncOnce([], at('02:30'))).toEqual([]);
    expect(await syncOnce([], at('01:30', 17))).toEqual([]);
    expect(await syncOnce([], at('02:00', 17))).toHaveLength(1);
    expect(await syncOnce([], at('02:30', 17))).toEqual([]);
    const back = await syncOnce(booked, { at: '2026-12-17T03:00:00Z' });
    expect(back).toHaveLength(1);
    expect(back[0]).toContain('syncing again');
    expect(await syncOnce(booked, { at: '2026-12-17T03:30:00Z' })).toEqual([]);
  });

  test('a short blip is never mentioned', async () => {
    save({ blocks: booked });
    await syncOnce([], at('00:00'));
    expect(await syncOnce(booked, { at: '2026-12-16T00:30:00Z' })).toEqual([]);
    expect(await syncOnce([], at('02:30'))).toEqual([]);
  });

  test('is reported again next run if Telegram did not accept the message', async () => {
    save({ blocks: booked });
    await syncOnce([], at('00:00'));
    await syncOnce([], { ...at('02:00'), sendOk: false });
    expect(await syncOnce([], at('02:30'))).toHaveLength(1);
  });

  test('never leaks the feed error or address', async () => {
    save({ blocks: booked });
    await syncOnce([], at('00:00'));
    const sent = await syncOnce([], at('02:00'));
    expect(sent.join() + readFileSync(outPath, 'utf8')).not.toContain('secret-url');
  });

  test.each([['an error page', '<html>Sorry</html>'], ['a cut-off feed', 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT']])(
    '%s counts as a failure, not as an empty calendar', async (_name, body) => {
      const sent = await change(booked, [], { raw: { [AGO]: body } });
      expect(saved().blocks).toEqual(booked);
      expect(sent).toEqual([]);
    });
});

describe('a channel whose calendar link is missing', () => {
  const booked = [block(AIR, '2026-12-25', '2026-12-26')];

  test('keeps its dates blocked and is reported like any other failure', async () => {
    save({ blocks: booked });
    expect(await syncOnce([], { at: '2026-12-16T00:00:00Z', unset: [AIR] })).toEqual([]);
    expect(saved().blocks).toEqual(booked);
    const sent = await syncOnce([], { at: '2026-12-16T02:00:00Z', unset: [AIR] });
    expect(saved().blocks).toEqual(booked);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Airbnb is not syncing');
  });

  test('is noticed even if it had no bookings when the link went missing', async () => {
    save({ blocks: [] });
    await syncOnce([], { at: '2026-12-16T00:00:00Z' });
    await syncOnce([], { at: '2026-12-16T00:30:00Z', unset: [BDC] });
    const sent = await syncOnce([], { at: '2026-12-16T02:30:00Z', unset: [BDC] });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Booking.com is not syncing');
  });

  test('is ignored if it was never connected', async () => {
    save({ blocks: [] });
    await syncOnce([], { at: '2026-12-16T00:00:00Z', unset: [AGO] });
    expect(await syncOnce([], { at: '2026-12-17T00:00:00Z', unset: [AGO] })).toEqual([]);
  });
});

test('a feed that hangs is given up on', async () => {
  const seen = vi.fn(async () => ({ ok: true, text: async () => '' }));
  vi.stubGlobal('fetch', seen);
  await sync.fetchIcs('https://example.test/x.ics');
  expect(seen.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});
