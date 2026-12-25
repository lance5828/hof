import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./Reminders.gs', import.meta.url), 'utf8');
// Real versions of synced-blocks.json from the repo history, oldest first.
const history: Feed[] = JSON.parse(readFileSync(new URL('./real-snapshots.json', import.meta.url), 'utf8'));
// The live alerter this script shares a project with. Override the path if it is not in this checkout.
const alerterPath = process.env.HOF_ALERTS_CODE ?? new URL('../gmail-telegram/Code.gs', import.meta.url);

type Block = { start: string; end: string; source: string };
type Feed = { lastSynced: string; blocks: Block[] };
const FB = 'Facebook Messenger', BOOKING = 'Booking.com', AIRBNB = 'Airbnb';
const GOOGLE = 'https://www.google.com/maps?cid=2251877185414821749';
const block = (start: string, end: string, source = FB): Block => ({ start, end, source });

let props: Record<string, string>, sent: any[], logs: string[], triggers: string[];
let locked: boolean, now: number, feed: () => { code: number; body: string }, telegram: () => void, app: any;

// '2026-12-22 19:00' in Manila
const at = (manila: string) => { now = Date.parse(manila.replace(' ', 'T') + ':00+08:00'); };
const serve = (blocks: Block[], lastSynced = new Date(now - 3600000).toISOString()) => {
  feed = () => ({ code: 200, body: JSON.stringify({ lastSynced, blocks }) });
};
const serveHistory = () => {
  feed = () => ({ code: 200, body: JSON.stringify(history.filter((h) => Date.parse(h.lastSynced) <= now).at(-1)) });
};
const tick = (manila: string) => { at(manila); app.checkReminders(); };
const tickWith = (manila: string, ...blocks: Block[]) => { at(manila); serve(blocks); app.checkReminders(); return sent.at(-1)?.text; };
const runBetween = (from: string, to: string) => {
  at(to); const end = now;
  for (at(from); now <= end; now += 30 * 60000) app.checkReminders();
};

const services = () => {
  class FakeDate extends Date { constructor(...a: any[]) { super(...((a.length ? a : [now]) as [any])); } static now() { return now; } }
  return {
    Date: FakeDate,
    console: { log: (s: string) => logs.push(s) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !locked, releaseLock() {} }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((h) => ({ getHandlerFunction: () => h })),
      deleteTrigger: (t: any) => { triggers = triggers.filter((h) => h !== t.getHandlerFunction()); },
      newTrigger: (h: string) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push(h) }) }) }),
    },
  };
};

beforeEach(() => {
  props = { TELEGRAM_BOT_TOKEN: '123:SECRET', TELEGRAM_CHAT_ID: '42' };
  sent = []; logs = []; triggers = []; locked = false; telegram = () => {};
  app = vm.createContext({
    ...services(),
    UrlFetchApp: { fetch: () => { const r = feed(); return { getResponseCode: () => r.code, getContentText: () => r.body }; } },
    // Helpers that live in the alerter's Code.gs
    requiredProperty: (n: string) => { if (!props[n]) throw new Error('Missing Script Property: ' + n); return props[n]; },
    callTelegram: (method: string, payload: any) => { telegram(); sent.push({ method, ...payload }); },
  });
  vm.runInContext(source, app);
  // The hand-confirmed stays are real dates; only their own tests should see them.
  vm.runInContext("if (typeof REMINDER_CONFIRMED !== 'undefined') REMINDER_CONFIRMED.length = 0", app);
});

describe('timing', () => {
  const stay = block('2026-12-10', '2026-12-12', BOOKING);

  it('sends evening, morning and review reminders in Manila time, once each', () => {
    at('2026-12-09 00:00');
    feed = () => ({ code: 200, body: JSON.stringify({ lastSynced: new Date(now).toISOString(), blocks: [stay] }) });
    const times: string[] = [];
    telegram = () => { times.push(new Date(now + 8 * 3600000).toISOString().slice(0, 16)); };
    runBetween('2026-12-08 00:00', '2026-12-14 00:00');
    expect(times).toEqual(['2026-12-09T19:00', '2026-12-10T07:00', '2026-12-12T07:00', '2026-12-12T13:00']);
    expect(sent.map((s) => s.text.match(/<b>(.*?)<\/b>/)[1])).toEqual([
      "TOMORROW'S ARRIVAL", 'TODAY: ARRIVAL', 'TODAY: DEPARTURE', 'REVIEW REMINDER']);
    expect(sent[0]).toMatchObject({ method: 'sendMessage', chat_id: '42', parse_mode: 'HTML' });
  });

  it('still sends if a booking appears later in the same time slot', () => {
    tickWith('2026-12-10 07:00');
    expect(sent).toHaveLength(0);
    tickWith('2026-12-10 08:30', stay);
    expect(sent).toHaveLength(1);
  });

  it('sends nothing on an empty day', () => {
    at('2026-12-01 00:00');
    feed = () => ({ code: 200, body: JSON.stringify({ lastSynced: new Date(now).toISOString(), blocks: [stay] }) });
    runBetween('2026-12-01 00:00', '2026-12-08 23:30');
    expect(sent).toHaveLength(0);
  });
});

describe('delivery', () => {
  const stay = block('2026-12-10', '2026-12-12', BOOKING);

  it('retries when Telegram rejects the message', () => {
    telegram = () => { throw new Error('Telegram error 500: down'); };
    expect(() => tickWith('2026-12-10 07:00', stay)).toThrow('Telegram error 500');
    telegram = () => {};
    tickWith('2026-12-10 07:30', stay); tickWith('2026-12-10 08:00', stay);
    expect(sent).toHaveLength(1);
  });

  it('does not risk a duplicate when delivery is unknown', () => {
    telegram = () => { throw new Error('Could not reach Telegram: timeout'); };
    expect(() => tickWith('2026-12-10 07:00', stay)).toThrow('Could not reach Telegram');
    telegram = () => {};
    tickWith('2026-12-10 07:30', stay);
    expect(sent).toHaveLength(0);
  });

  it('does nothing while another run holds the lock', () => {
    locked = true;
    tickWith('2026-12-10 07:00', stay);
    expect(sent).toHaveLength(0);
  });
});

describe('unreliable data', () => {
  const failures: [string, () => { code: number; body: string }][] = [
    ['HTTP error', () => ({ code: 503, body: '' })],
    ['HTML instead of JSON', () => ({ code: 200, body: '<html>' })],
    ['missing blocks', () => ({ code: 200, body: '{"lastSynced":"2026-12-10T00:00:00Z"}' })],
    ['network failure', () => { throw new Error('Address unavailable'); }],
  ];

  it.each(failures)('recovers from %s at the next check', (_, fail) => {
    at('2026-12-10 07:00'); feed = fail; app.checkReminders();
    expect(sent).toHaveLength(0);
    tickWith('2026-12-10 07:30', block('2026-12-10', '2026-12-11'));
    expect(sent).toHaveLength(1);
  });

  it.each(failures)('says once that it could not check after a whole slot of %s', (_, fail) => {
    feed = fail;
    runBetween('2026-12-10 07:00', '2026-12-10 12:30');
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain('COULD NOT CHECK');
  });

  it('stays quiet about a late failure once the slot had one good check', () => {
    tickWith('2026-12-10 07:00');
    feed = failures[0][1]; tick('2026-12-10 11:00'); tick('2026-12-10 11:30');
    expect(sent).toHaveLength(0);
    tick('2026-12-11 11:00'); // a new day needs its own good check
    expect(sent).toHaveLength(1);
  });

  it('does not treat day-old data as proof of an empty day', () => {
    at('2026-12-10 07:00'); serve([], '2026-12-08T20:00:00.000Z');
    runBetween('2026-12-10 07:00', '2026-12-10 12:30');
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain('COULD NOT CHECK');
  });

  it('shows the calendar age, and warns once it is 6 hours old', () => {
    at('2026-12-10 07:00');
    serve([block('2026-12-10', '2026-12-11')], '2026-12-09T22:00:00.000Z'); app.checkReminders();
    expect(sent[0].text).toContain('Calendar updated Thu 10 Dec, 6:00 AM PHT');
    expect(sent[0].text).not.toContain('hours old');
    at('2026-12-11 07:00');
    serve([block('2026-12-10', '2026-12-11')], '2026-12-10T14:00:00.000Z'); app.checkReminders();
    expect(sent[1].text).toContain('9 hours old');
  });
});

describe('uncertain entries', () => {
  it('never claims a guest name', () => {
    expect(tickWith('2026-12-10 07:00', block('2026-12-10', '2026-12-11'))).toContain('no guest names');
  });

  it('lists the same stay from two sources once', () => {
    const text = tickWith('2026-12-10 07:00', block('2026-12-10', '2026-12-11'), block('2026-12-10', '2026-12-11', BOOKING), block('2026-12-10', '2026-12-11'));
    expect(text.match(/1 night/g)).toHaveLength(1);
    expect(text).toContain('Booking.com + shared calendar');
    expect(text).not.toContain('overlap');
  });

  it('flags entries that disagree on the dates', () => {
    const text = tickWith('2026-12-31 07:00', block('2026-12-31', '2027-01-02', BOOKING), block('2026-12-31', '2027-01-03'));
    expect(text).toContain('2 nights'); expect(text).toContain('3 nights');
    expect(text).toContain('one stay entered twice or a double booking');
  });

  it('flags an arrival inside another entry', () => {
    const text = tickWith('2026-11-28 07:00', block('2026-11-23', '2026-11-29'), block('2026-11-28', '2026-11-29'));
    expect(text).toContain('Mon 23 Nov to Sun 29 Nov');
    expect(text).toContain('one stay entered twice or a double booking');
  });

  it('is firm about a turnover into a channel booking', () => {
    const text = tickWith('2026-12-11 07:00', block('2026-12-10', '2026-12-11'), block('2026-12-11', '2026-12-12', AIRBNB));
    expect(text).toContain('<b>SAME-DAY TURNOVER</b>');
    expect(text).not.toContain('staying on');
  });

  it('hedges a turnover into a shared calendar entry', () => {
    const text = tickWith('2026-12-11 07:00', block('2026-12-10', '2026-12-11'), block('2026-12-11', '2026-12-12'));
    expect(text).toContain('<b>POSSIBLE SAME-DAY TURNOVER</b>');
    expect(text).toContain('same guest is staying on');
  });

  it('warns the evening before a turnover', () => {
    expect(tickWith('2026-12-10 19:00', block('2026-12-10', '2026-12-11'), block('2026-12-11', '2026-12-12', AIRBNB))).toContain('SAME-DAY TURNOVER');
  });

  it('says a long entry may be closed dates', () => {
    expect(tickWith('2026-08-15 07:00', block('2026-08-15', '2026-09-01'))).toContain('may be dates you closed');
  });

  it('reports a lone zero-night entry as unclear, never as an arrival or review', () => {
    const lone = block('2026-12-12', '2026-12-12');
    expect(tickWith('2026-12-11 19:00', lone)).toContain('UNCLEAR ENTRY');
    expect(sent[0].text).not.toContain('Check-in');
    tickWith('2026-12-12 07:00', lone); tickWith('2026-12-12 13:00', lone);
    expect(sent).toHaveLength(2);
  });

  it('ignores a zero-night entry that sits beside a real stay', () => {
    expect(tickWith('2026-12-24 07:00', block('2026-12-24', '2026-12-24'), block('2026-12-24', '2026-12-25'))).not.toContain('nclear');
    tickWith('2026-11-16 07:00', block('2026-11-14', '2026-11-17'), block('2026-11-16', '2026-11-16'));
    expect(sent).toHaveLength(1);
  });
});

describe('a stay that ends while another entry covers the night', () => {
  const both = [block('2026-12-10', '2026-12-12', BOOKING), block('2026-12-10', '2026-12-13')];

  it('warns the evening before and that morning about a possible arrival', () => {
    expect(tickWith('2026-12-11 19:00', ...both)).toContain('TOMORROW: POSSIBLE ARRIVAL');
    const morning = tickWith('2026-12-12 07:00', ...both);
    expect(morning).toContain('TODAY: DEPARTURE AND POSSIBLE ARRIVAL');
    expect(morning).toContain('POSSIBLE SAME-DAY TURNOVER');
    expect(morning).toContain('someone may arrive, the same guest may be staying on, or the dates may be closed');
  });
});

describe('stays confirmed by hand', () => {
  const calendar = history.at(-1)!.blocks;
  const on = (manila: string) => tickWith(manila, ...calendar);
  beforeEach(() => { vm.runInContext(source.match(/const REMINDER_CONFIRMED = (\[[\s\S]*?\n\]);/)![1]
    + '.forEach(function (b) { REMINDER_CONFIRMED.push(b); })', app); });

  it('holds dates and a source only', () => {
    const list = JSON.parse(vm.runInContext('JSON.stringify(REMINDER_CONFIRMED)', app));
    expect(list).toEqual([block('2026-12-25', '2026-12-26', BOOKING), block('2026-12-31', '2027-01-02', BOOKING)]);
  });

  it('25 to 26 Dec: one Booking.com stay, with no double booking warning', () => {
    const arrival = on('2026-12-24 19:00');
    expect(arrival).toContain('Booking.com + shared calendar');
    expect(arrival).toContain('was active on Booking.com when checked on Tue 22 Dec');
    expect(arrival).not.toContain('double booking');
    const review = on('2026-12-26 13:00');
    expect(review).toContain('review on Booking.com');
    expect(review).not.toContain(GOOGLE);
  });

  it('31 Dec to 2 Jan: one Booking.com stay, although the shared entry runs to 3 Jan', () => {
    const arrival = on('2026-12-30 19:00');
    expect(arrival).toContain('Thu 31 Dec to Sat 2 Jan (2 nights)\nSource: Booking.com + shared calendar');
    expect(arrival).not.toMatch(/3 Jan|double booking|overlap/);
  });

  it('2 Jan: a checkout with a possible arrival, because the next night is unexplained', () => {
    expect(on('2027-01-01 19:00')).toContain('TOMORROW: POSSIBLE ARRIVAL');
    const morning = on('2027-01-02 07:00');
    expect(morning).toContain('TODAY: DEPARTURE AND POSSIBLE ARRIVAL');
    expect(morning).toContain('someone may arrive');
    expect(morning).not.toContain('double booking');
    const review = on('2027-01-02 13:00');
    expect(review).toContain('review on Booking.com');
    expect(review).not.toContain(GOOGLE);
  });

  it('3 Jan: says it is not known whether anyone stayed', () => {
    const morning = on('2027-01-03 07:00');
    expect(morning).toContain('TODAY: POSSIBLE DEPARTURE');
    expect(morning).toContain('Sat 2 Jan to Sun 3 Jan (1 night)');
    expect(morning).toContain('It is not known whether anyone stayed that night');
    const review = on('2027-01-03 13:00');
    expect(review).toContain('may have ended');
    expect(review).not.toContain('review on Booking.com');
  });

  it('2 Jan: a real entry for that night is an ordinary arrival', () => {
    const text = tickWith('2027-01-02 07:00', ...calendar, block('2027-01-02', '2027-01-03'));
    expect(text).toContain('TODAY: DEPARTURE AND ARRIVAL');
    expect(tickWith('2027-01-03 07:00', ...calendar, block('2027-01-02', '2027-01-03')).match(/Sat 2 Jan to Sun 3 Jan/g)).toHaveLength(1);
  });

  it('appears in the preview, and once only if the feed lists the stay again', () => {
    at('2026-12-22 12:00'); serve(calendar); app.previewReminders();
    expect(logs.join('\n')).toContain('Booking.com + shared calendar');
    const text = tickWith('2026-12-25 07:00', ...calendar, block('2026-12-25', '2026-12-26', BOOKING));
    expect(text.match(/Fri 25 Dec to Sat 26 Dec/g)).toHaveLength(1);
    expect(text).not.toContain('when checked on');
  });
});

describe('review reminder', () => {
  const copy = (text: string) => [...text.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map((m) => m[1]);

  it.each([
    [BOOKING, 'review on Booking.com'], [AIRBNB, 'review on Airbnb'], [FB, GOOGLE],
  ])('asks %s guests for the right review', (source, expected) => {
    const texts = copy(tickWith('2026-12-11 13:00', block('2026-12-10', '2026-12-11', source)));
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain(expected);
    expect(texts[0]).toMatch(/^Hi \[name\]! /);
    expect(texts[0]).toMatch(/The Home of France Team$/);
  });

  it('uses the channel text when the shared calendar repeats the stay', () => {
    const texts = copy(tickWith('2026-12-11 13:00', block('2026-12-10', '2026-12-11'), block('2026-12-10', '2026-12-11', BOOKING)));
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain('Booking.com');
  });

  it('offers both texts when a different channel entry overlaps', () => {
    const text = tickWith('2027-01-03 13:00', block('2026-12-31', '2027-01-03'), block('2027-01-01', '2027-01-02', BOOKING));
    expect(copy(text)).toHaveLength(2);
    expect(text).toContain('Use only the one that matches');
  });

  it('gives no invented text for Agoda', () => {
    const text = tickWith('2026-12-11 13:00', block('2026-12-10', '2026-12-11', 'Agoda'));
    expect(copy(text)).toHaveLength(0);
    expect(text).toContain('No review text is set up for Agoda');
  });

  it('says to wait if the same guest may be staying on', () => {
    expect(tickWith('2026-12-11 13:00', block('2026-12-10', '2026-12-11'), block('2026-12-11', '2026-12-12'))).toContain('wait until they leave');
  });
});

describe('stays that leave the feed', () => {
  const stay = block('2026-12-10', '2026-12-11', BOOKING);

  it('stays silent about a booking cancelled before arrival day', () => {
    tickWith('2026-12-09 18:00', stay); tickWith('2026-12-09 18:30');
    tickWith('2026-12-10 07:00'); tickWith('2026-12-11 13:00');
    expect(sent).toHaveLength(0);
  });

  it('remembers a booking that disappears after arrival, and says so', () => {
    tickWith('2026-12-10 23:30', stay);
    const text = tickWith('2026-12-11 13:00');
    expect(text).toContain('review on Booking.com');
    expect(text).toContain('no longer in the Booking.com feed');
  });

  it('says when a shared entry replaced a channel booking before arrival', () => {
    tickWith('2026-12-08 12:00', stay); tickWith('2026-12-08 12:30');
    const replacement = block('2026-12-10', '2026-12-12');
    expect(tickWith('2026-12-10 07:00', replacement)).toContain('Booking.com listed Thu 10 Dec to Fri 11 Dec until Tue 8 Dec');
    const review = tickWith('2026-12-12 13:00', replacement);
    expect(review).toContain('It may be cancelled, moved, or still active. Check Booking.com.');
    expect(review).not.toContain('was cancelled or moved');
    expect(review).toContain('review on Booking.com'); expect(review).toContain(GOOGLE);
  });

  it('reports a possible checkout when the dropped stay ends inside a longer shared entry', () => {
    const longer = block('2026-12-10', '2026-12-13');
    tickWith('2026-12-08 12:00', stay); tickWith('2026-12-08 12:30');
    const morning = tickWith('2026-12-11 07:00', longer);
    expect(morning).toContain('TODAY: POSSIBLE DEPARTURE');
    expect(morning).toContain('Thu 10 Dec to Fri 11 Dec (1 night)');
    expect(morning).toContain('until Tue 8 Dec. It may be cancelled, moved, or still active. Check Booking.com.');
    const review = tickWith('2026-12-11 13:00', longer);
    expect(review).toContain('review on Booking.com');
    expect(review).not.toContain(GOOGLE);
    expect(review).toContain('may have ended');
  });

  it('stays silent about a dropped stay with no shared entry on its nights', () => {
    tickWith('2026-12-08 12:00', stay); tickWith('2026-12-08 12:30');
    tickWith('2026-12-11 07:00', block('2026-12-14', '2026-12-16')); tickWith('2026-12-11 13:00', block('2026-12-14', '2026-12-16'));
    expect(sent).toHaveLength(0);
  });

  it('ignores the withdrawal when the booking returns, or a new channel booking takes the dates', () => {
    tickWith('2026-12-08 12:00', stay); tickWith('2026-12-08 12:30'); tickWith('2026-12-08 13:00', stay);
    expect(tickWith('2026-12-10 07:00', stay)).not.toContain('until Tue 8 Dec');
    props = { ...props, HOF_REMINDER_STAYS: '[]' };
    tickWith('2026-12-08 12:00', stay); tickWith('2026-12-08 12:30');
    expect(tickWith('2026-12-11 07:00', block('2026-12-10', '2026-12-11', AIRBNB))).not.toContain('Booking.com listed');
  });

  it('never remembers the Airbnb block a year ahead', () => {
    tickWith('2026-12-22 12:00', block('2027-12-22', '2027-12-23', AIRBNB));
    expect(props.HOF_REMINDER_STAYS ?? '[]').toBe('[]');
  });

  it('clears old memories', () => {
    tickWith('2026-12-10 23:30', stay); tickWith('2026-12-30 03:00');
    expect(JSON.parse(props.HOF_REMINDER_STAYS)).toEqual([]);
  });
});

describe('real history', () => {
  beforeEach(serveHistory);

  it('17 to 18 Dec: keeps the Booking.com review after the feed dropped the stay', () => {
    runBetween('2026-12-17 06:00', '2026-12-18 17:30');
    const review = sent.at(-1).text;
    expect(review).toContain('REVIEW REMINDER');
    expect(review).toContain('review on Booking.com');
    expect(review).not.toContain(GOOGLE);
    // A same-day booking that first appeared at 10:02 AM still gets a morning message.
    expect(sent[0].text).toContain('TODAY: ARRIVAL');
    expect(sent).toHaveLength(3);
  });

  it('24 to 25 Oct: one stay, first on Booking.com and then only in the shared calendar', () => {
    runBetween('2026-10-24 09:30', '2026-10-25 17:30');
    const review = sent.at(-1).text;
    expect(review).toContain('Booking.com + shared calendar');
    expect(review).toContain('review on Booking.com');
  });

  it('25 to 26 Dec: remembers that Booking.com held these dates until 18 Dec', () => {
    runBetween('2026-12-17 06:00', '2026-12-26 17:30');
    const review = sent.at(-1).text;
    expect(review).toContain('Booking.com listed Fri 25 Dec to Sat 26 Dec until Fri 18 Dec');
    expect(review).toContain('review on Booking.com'); expect(review).toContain(GOOGLE);
  });

  it('22 to 24 Dec: back-to-back one-night entries are never called certain turnovers', () => {
    runBetween('2026-12-22 10:00', '2026-12-24 17:30');
    expect(sent[0].text).toContain('Wed 23 Dec to Thu 24 Dec (1 night)');
    expect(sent[0].text).toContain('back-to-back entries until Wed 30 Dec');
    const morning = sent.find((s) => s.text.includes('</b>\nThu 24 Dec') && s.text.includes('TODAY')).text;
    expect(morning).toContain('POSSIBLE SAME-DAY TURNOVER');
    expect(sent.map((s) => s.text).join()).not.toContain('Source: Airbnb');
  });
});

describe('run by hand', () => {
  it('previews without sending or saving anything', () => {
    at('2026-12-22 12:00'); serveHistory();
    app.previewReminders();
    expect(logs.join('\n')).toContain("TOMORROW'S ARRIVAL");
    expect(sent).toHaveLength(0);
    expect(Object.keys(props)).toEqual(['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']);
  });

  it('installs one trigger and leaves the email alerter alone', () => {
    triggers = ['checkBookingEmails'];
    app.installReminders(); app.installReminders();
    expect(triggers).toEqual(['checkBookingEmails', 'checkReminders']);
    app.uninstallReminders();
    expect(triggers).toEqual(['checkBookingEmails']);
  });
});

describe.skipIf(!existsSync(alerterPath))('beside the live alerter', () => {
  const alerter = existsSync(alerterPath) ? readFileSync(alerterPath, 'utf8') : '';
  const globals = (code: string) => [...code.matchAll(/^(?:const|let|var|function)\s+(\w+)/gm)].map((m) => m[1]);

  it('shares no global names', () => {
    expect(globals(source).filter((n) => globals(alerter).includes(n))).toEqual([]);
  });

  it('sends through the real Telegram helper', () => {
    const calls: any[] = [];
    at('2026-12-10 07:00'); serve([block('2026-12-10', '2026-12-11')]);
    const project: any = vm.createContext({ ...services(), UrlFetchApp: { fetch: (url: string, o: any) => {
      if (url.includes('hofstaycation.com')) { const r = feed(); return { getResponseCode: () => r.code, getContentText: () => r.body }; }
      calls.push({ url, ...JSON.parse(o.payload) });
      return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{}}' };
    } } });
    vm.runInContext(alerter, project); vm.runInContext(source, project);
    project.checkReminders();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/sendMessage$/);
    expect(calls[0].text).toContain('TODAY: ARRIVAL');
  });
});
