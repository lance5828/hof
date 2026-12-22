// Fetches iCal feeds from Airbnb/Booking.com/Agoda plus a manually-managed Google
// Calendar (for Messenger/walk-in bookings), extracts booked date ranges, and writes
// them to public/data/synced-blocks.json. Run by .github/workflows/sync-calendar.yml on a
// schedule — no dependencies needed.
//
// It also compares each run with the previous one and sends a Telegram alert when
// Booking.com / Airbnb / Agoda dates are added (new booking) or removed (cancellation),
// or when a channel's feed keeps failing.

const fs = require('fs');
const path = require('path');

// A channel with no link is skipped until it is first connected. After that, a missing
// link counts as a failure. To drop a channel for good, remove its line here.
const SOURCES = [
  { name: 'Airbnb', url: process.env.AIRBNB_ICAL_URL },
  { name: 'Booking.com', url: process.env.BOOKINGCOM_ICAL_URL },
  { name: 'Agoda', url: process.env.AGODA_ICAL_URL },
  { name: 'Facebook Messenger', url: process.env.GOOGLE_CALENDAR_ICAL_URL }
];

// Channels that trigger a Telegram alert. Messenger/manual blocks are left out
// because you add those yourself.
const ALERT_SOURCES = ['Booking.com', 'Airbnb', 'Agoda'];

// Only alert on dates within roughly the next year. Channels close dates beyond their
// booking window, and that far-future block shifts forward every day — without
// this filter you'd get a false alert daily. Kept a few days short of 365 because
// Airbnb's moving block sits 364-365 days ahead.
const ALERT_WINDOW_DAYS = 360;

// A channel that fails is only worth a message once it has been down for a while;
// after that, one reminder a day until it recovers.
const FAILING_ALERT_AFTER_MS = 2 * 60 * 60 * 1000;
const FAILING_REMIND_EVERY_MS = 24 * 60 * 60 * 1000;

const NETWORK_TIMEOUT_MS = 30 * 1000;

// Where to go for the full booking details (the iCal feed only contains dates).
const DASHBOARD_LINKS = {
  'Booking.com': 'https://admin.booking.com',
  'Airbnb': 'https://www.airbnb.com/hosting/reservations',
  'Agoda': 'https://ycs.agoda.com'
};

const OUT_PATH = path.join(__dirname, '..', '..', 'public', 'data', 'synced-blocks.json');
const MANUAL_PATH = path.join(__dirname, '..', '..', 'public', 'data', 'manual-blocks.json');

// How each source is named in messages, where that differs from its label.
const DISPLAY_NAMES = {
  'Facebook Messenger': 'your Google Calendar',
  'Manual': 'the website\'s manual block list'
};

// ===== iCal parsing =====

function unfoldLines(text) {
  // iCal continuation lines start with a space or tab — join them to the previous line.
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function icsDateToIso(raw) {
  // Handles YYYYMMDD or YYYYMMDDTHHMMSSZ — we only need the date part (all-day booking blocks).
  var digits = raw.replace(/[^0-9]/g, '');
  var y = digits.slice(0, 4), m = digits.slice(4, 6), d = digits.slice(6, 8);
  return y + '-' + m + '-' + d;
}

function parseIcs(text, sourceName) {
  var lines = unfoldLines(text).split('\n');
  var blocks = [];
  var cur = null;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line === 'BEGIN:VEVENT') { cur = {}; }
    else if (line === 'END:VEVENT') {
      if (cur && cur.start && cur.end) {
        blocks.push({ start: cur.start, end: cur.end, source: sourceName });
      }
      cur = null;
    } else if (cur) {
      if (line.indexOf('DTSTART') === 0) { cur.start = icsDateToIso(line.split(':')[1]); }
      else if (line.indexOf('DTEND') === 0) { cur.end = icsDateToIso(line.split(':')[1]); }
    }
  }
  return blocks;
}

// A channel can answer "200 OK" with an error page or half a file. Reading that as an
// empty calendar would open every booked date, so treat it as a failed fetch.
function assertCompleteCalendar(text) {
  if (text.indexOf('BEGIN:VCALENDAR') === -1 || text.indexOf('END:VCALENDAR') === -1) {
    throw new Error('Response is not a complete calendar');
  }
}

async function fetchIcs(url) {
  var res = await fetch(url, { signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS) });
  if (!res.ok) { throw new Error('Fetch failed: ' + res.status); }
  return res.text();
}

// ===== Helpers =====

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return {};
  }
}

function blockKey(b) { return b.source + '|' + b.start + '|' + b.end; }

function manilaToday(now) {
  // YYYY-MM-DD in Philippine time, so "today" matches the property's calendar.
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
}

function addDays(iso, n) {
  var d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function nightsBetween(start, end) {
  return Math.round((new Date(end + 'T00:00:00Z') - new Date(start + 'T00:00:00Z')) / 86400000);
}

function prettyDate(iso) {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  });
}

function isAlertable(b, today) {
  return ALERT_SOURCES.indexOf(b.source) !== -1 &&
    nightsBetween(b.start, b.end) > 0 &&
    b.end > today &&                                  // not already over
    b.start <= addDays(today, ALERT_WINDOW_DAYS);     // not the far-future closed window
}

function uniqueByKey(blocks) {
  var seen = {};
  return blocks.filter(function (b) {
    var k = blockKey(b);
    if (seen[k]) { return false; }
    seen[k] = true;
    return true;
  });
}

function displayName(source) { return DISPLAY_NAMES[source] || source; }

// The nights a block takes up. The end date is checkout day, so it is not included
// (same rule as the website), and a block that starts and ends on one day has none.
function nightsOf(b) {
  var nights = [];
  for (var d = b.start; d < b.end; d = addDays(d, 1)) { nights.push(d); }
  return nights;
}

function nightSet(blocks) { return new Set(blocks.flatMap(nightsOf)); }

// Joins consecutive nights back into { start, end } ranges.
function toRanges(nights) {
  var ranges = [];
  nights.forEach(function (night) {
    var last = ranges[ranges.length - 1];
    if (last && last.end === night) { last.end = addDays(night, 1); }
    else { ranges.push({ start: night, end: addDays(night, 1) }); }
  });
  return ranges;
}

// ===== What changed since the last sync =====

function findAdded(prevBlocks, allBlocks, today) {
  var prevKeys = new Set(prevBlocks.map(blockKey));
  return uniqueByKey(allBlocks.filter(function (b) {
    if (prevKeys.has(blockKey(b)) || !isAlertable(b, today)) { return false; }
    // A stay that only got shorter has no new nights, so it isn't a new booking.
    var had = nightSet(prevBlocks.filter(function (p) { return p.source === b.source; }));
    return nightsOf(b).some(function (n) { return !had.has(n); });
  }));
}

// For each block that disappeared, splits its upcoming nights into those now open and
// those another source still blocks. Booking.com stops listing dates that also reach it
// through its Google Calendar import, so a vanished block alone doesn't mean open dates.
function findRemoved(prevBlocks, allBlocks, manualBlocks, failedSources, today) {
  var currentKeys = new Set(allBlocks.map(blockKey));
  var blocking = allBlocks.concat(manualBlocks);
  return uniqueByKey(prevBlocks.filter(function (b) {
    return failedSources.indexOf(b.source) === -1 &&
      !currentKeys.has(blockKey(b)) && isAlertable(b, today);
  })).map(function (b) {
    var sameSource = nightSet(allBlocks.filter(function (c) { return c.source === b.source; }));
    var others = blocking.filter(function (c) { return c.source !== b.source; });
    var covered = nightSet(others);
    var gone = nightsOf(b).filter(function (n) { return n >= today && !sameSource.has(n); });
    var held = gone.filter(function (n) { return covered.has(n); });
    return {
      source: b.source,
      open: toRanges(gone.filter(function (n) { return !covered.has(n); })),
      held: toRanges(held),
      heldBy: Array.from(new Set(others.filter(function (c) {
        return nightsOf(c).some(function (n) { return held.indexOf(n) !== -1; });
      }).map(function (c) { return c.source; })))
    };
  }).filter(function (r) { return r.open.length || r.held.length; });
}

function describeStay(b) {
  var n = nightsBetween(b.start, b.end);
  return '📅 ' + prettyDate(b.start) + ' → ' + prettyDate(b.end) + ' (' + n + (n === 1 ? ' night)' : ' nights)');
}

// ===== Telegram =====

// Returns whether Telegram accepted the message.
async function sendTelegram(text) {
  var token = process.env.TELEGRAM_BOT_TOKEN;
  var chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.log('Telegram secrets not set — skipping alert:\n' + text);
    return false;
  }
  try {
    var res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS)
    });
    if (!res.ok) {
      console.error('Telegram send failed: ' + res.status); // status only, these logs are public
    } else {
      console.log('Telegram alert sent.');
    }
    return res.ok;
  } catch (e) {
    // Never fail the whole sync just because Telegram is down.
    console.error('Telegram send failed — ' + e.message);
    return false;
  }
}

function newBookingMessage(b) {
  return '🔔 New ' + b.source + ' booking\n\n' +
    describeStay(b) + '\n\n' +
    'These dates are now blocked on your website.\n' +
    'The calendar feed only shows dates — open ' + b.source + ' for the guest name and payout ' +
    '(if you closed these dates yourself, you can ignore this):\n' +
    DASHBOARD_LINKS[b.source];
}

function removedMessage(r) {
  var heldBy = r.heldBy.map(displayName).join(' and ');
  var held = r.held.map(describeStay).join('\n');
  var ifCancelled = 'If the guest cancelled, remove the leftover entry from ' + heldBy + ' to reopen them.';

  if (!r.open.length) {
    return 'ℹ️ ' + r.source + ' no longer lists these dates\n\n' +
      held + '\n\n' +
      'They are still blocked on your website by ' + heldBy + ', so nothing has opened up. ' +
      ifCancelled + ' Otherwise there is nothing to do.\n' +
      DASHBOARD_LINKS[r.source];
  }
  return '↩️ ' + r.source + ' dates freed up\n\n' +
    r.open.map(describeStay).join('\n') + '\n\n' +
    'Likely a cancellation or date change. These dates are open again on your website.\n' +
    (r.held.length ? '\nStill blocked by ' + heldBy + ':\n' + held + '\n' + ifCancelled + '\n' : '') +
    DASHBOARD_LINKS[r.source];
}

function failingMessage(source, since) {
  return '⚠️ ' + displayName(source) + ' is not syncing\n\n' +
    'The website has not been able to read this calendar since ' + since.toLocaleString('en-US', {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila'
    }) + ' (Philippine time).\n\n' +
    'Dates already known stay blocked, but NEW bookings there are not reaching your website. ' +
    'Check that calendar before confirming a direct booking. If this continues, its calendar link may be missing or out of date.';
}

function recoveredMessage(source) {
  return '✅ ' + displayName(source) + ' is syncing again. Your website has its latest dates.';
}

// Tracks how long each channel has been failing, sends the messages that are due, and
// returns the record to save for the next run.
async function reportFailingSources(prevFailing, failedSources, workingSources, now, send) {
  var failing = {};
  for (var i = 0; i < failedSources.length; i++) {
    var name = failedSources[i];
    var record = Object.assign({ since: now.toISOString() }, prevFailing[name]);
    var due = record.alertedAt
      ? now - new Date(record.alertedAt) >= FAILING_REMIND_EVERY_MS
      : now - new Date(record.since) >= FAILING_ALERT_AFTER_MS;
    if (due && await send(failingMessage(name, new Date(record.since)))) { record.alertedAt = now.toISOString(); }
    failing[name] = record;
  }
  for (var j = 0; j < workingSources.length; j++) {
    var was = prevFailing[workingSources[j]];
    if (was && was.alertedAt) { await send(recoveredMessage(workingSources[j])); }
  }
  return failing;
}

// ===== Main =====

// Everything that touches the outside world comes in through `deps`, so the tests can
// run a whole sync without calling Telegram or the real calendars.
async function run(deps) {
  var fetchIcs = deps.fetchIcs, send = deps.send;
  var now = deps.now, outPath = deps.outPath;
  var prev = readJson(outPath);
  var prevBlocks = Array.isArray(prev.blocks) ? prev.blocks : null;
  var allBlocks = [];
  var failedSources = [];

  // Without this, a deleted or blank link would drop that channel silently and open its
  // booked dates.
  var connected = new Set((prev.connected || []).concat((prevBlocks || []).map(function (b) { return b.source; })));
  var sources = deps.sources.filter(function (s) {
    if (!s.url && !connected.has(s.name)) { console.log(s.name + ': not connected (no calendar link set)'); }
    return s.url || connected.has(s.name);
  });

  for (var i = 0; i < sources.length; i++) {
    var s = sources[i];
    try {
      if (!s.url) { throw new Error('its calendar link is missing'); }
      var text = await fetchIcs(s.url);
      assertCompleteCalendar(text);
      var blocks = parseIcs(text, s.name);
      console.log(s.name + ': ' + blocks.length + ' booked range(s) found');
      allBlocks = allBlocks.concat(blocks);
    } catch (e) {
      failedSources.push(s.name);
      // Keep this channel's dates from the last successful sync, so a temporary
      // outage doesn't open booked dates on the website or trigger false alerts.
      var kept = prevBlocks ? prevBlocks.filter(function (b) { return b.source === s.name; }) : [];
      allBlocks = allBlocks.concat(kept);
      console.error(s.name + ': failed to sync — ' + e.message + ' (kept ' + kept.length + ' range(s) from last sync)');
    }
  }

  var workingSources = sources.map(function (s) { return s.name; })
    .filter(function (name) { return failedSources.indexOf(name) === -1; });
  var failing = await reportFailingSources(prev.failing || {}, failedSources, workingSources, now, send);

  var output = {
    _comment: 'Auto-generated by .github/workflows/sync-calendar.yml from Airbnb/Booking.com/Agoda and the manual-blocks Google Calendar. Do not edit by hand — changes will be overwritten on the next sync.',
    lastSynced: now.toISOString(),
    connected: sources.map(function (s) { return s.name; }),
    blocks: allBlocks
  };
  if (Object.keys(failing).length) { output.failing = failing; }
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n');
  console.log('Wrote ' + allBlocks.length + ' total block(s) to ' + outPath);

  // ----- Alerts -----
  if (process.env.TEST_ALERT === 'true') {
    await send('✅ Home of France calendar alerts are connected.\n\nYou\'ll get a message here within about 30 minutes whenever Booking.com dates are booked or freed up.');
  }

  if (!prevBlocks) {
    console.log('No previous sync file — skipping alerts this run.');
    return;
  }

  var today = manilaToday(now);
  var manualBlocks = (readJson(deps.manualPath).blocks || []).map(function (b) {
    return { start: b.start, end: b.end, source: 'Manual' };
  });
  var added = findAdded(prevBlocks, allBlocks, today);
  var removed = findRemoved(prevBlocks, allBlocks, manualBlocks, failedSources, today);

  console.log('Alerts: ' + added.length + ' new, ' + removed.length + ' removed.');

  for (var a = 0; a < added.length; a++) { await send(newBookingMessage(added[a])); }
  for (var r = 0; r < removed.length; r++) { await send(removedMessage(removed[r])); }
}

if (require.main === module) {
  run({ sources: SOURCES, fetchIcs: fetchIcs, send: sendTelegram, now: new Date(), outPath: OUT_PATH, manualPath: MANUAL_PATH })
    .catch(function (e) { console.error(e); process.exit(1); });
}

module.exports = { run: run, fetchIcs: fetchIcs };
