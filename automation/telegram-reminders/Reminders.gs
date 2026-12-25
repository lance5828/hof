// Home of France: daily arrival, departure and review reminders in Telegram.
// Second file in the "Home of France - Booking alerts" Apps Script project.
// Uses callTelegram() and requiredProperty() from Code.gs, and no new permissions.
//
// The calendar file holds dates and a source only, never guest names. Anything it
// cannot tell us is said in the message instead of guessed.
//
// Every name here starts with REMINDER/reminder (or is run by hand) because all
// files in an Apps Script project share one global scope.

const REMINDER_FEED_URL = 'https://hofstaycation.com/data/synced-blocks.json';
const REMINDER_REVIEW_URL = 'https://www.google.com/maps?cid=2251877185414821749';
const REMINDER_SHARED = 'Facebook Messenger'; // the shared Google Calendar
const REMINDER_DAY_MS = 86400000;

// Manila hours. A slot stays open until `until`, so a failed check can be retried
// and a booking that appears late is still reported. Each slot sends once a day.
const REMINDER_SLOTS = [
  { name: 'morning', from: 7, until: 12, build: reminderMorning },
  { name: 'review', from: 13, until: 18, build: reminderReview },
  { name: 'evening', from: 19, until: 23, build: reminderEvening }
];
const REMINDER_OLD_HOURS = 6;       // warn when the calendar is at least this old
const REMINDER_USELESS_HOURS = 24;  // too old to prove that nothing is happening
const REMINDER_LONG_NIGHTS = 7;     // this long may be dates the owner closed
const REMINDER_KEEP_DAYS = 7;       // how long a finished channel stay is remembered
const REMINDER_AHEAD_DAYS = 90;     // leaves out the closed dates channels list a year ahead

// Stays that Booking.com's feed dropped although its reservations page showed them as
// active on REMINDER_CONFIRMED_ON. The owner confirmed that the shared calendar entry
// starting the same day is the same guest. Dates and source only: this file is public.
// Delete entries once they are over, and at once if the booking is cancelled.
const REMINDER_CONFIRMED_ON = '2026-12-22';
const REMINDER_CONFIRMED = [
  { start: '2026-12-25', end: '2026-12-26', source: 'Booking.com' },
  { start: '2026-12-31', end: '2027-01-02', source: 'Booking.com' }
];

// ===== Scheduled check =====

function checkReminders() {
  const lock = LockService.getScriptLock(); // shared with the email check
  if (!lock.tryLock(20000)) return;
  try {
    const now = Date.now();
    const today = reminderManila(now).slice(0, 10);
    const hour = Number(reminderManila(now).slice(11, 13));

    let feed = null, problem = '';
    try {
      feed = reminderFetch(now);
      feed.blocks = reminderRemember(feed.blocks, today);
    } catch (e) {
      problem = e.message;
      console.log('Calendar check failed: ' + problem);
    }

    const slot = REMINDER_SLOTS.filter(function (s) { return hour >= s.from && hour < s.until; })[0];
    if (!slot || reminderMarks('HOF_REMINDER_SENT')[slot.name] === today) return;

    let text = feed && slot.build(feed, today, now);
    if (!text) {
      if (feed && reminderAge(feed, now) >= REMINDER_USELESS_HOURS) {
        problem = 'It was last updated ' + reminderStamp(Date.parse(feed.lastSynced)) + '.';
      }
      if (!problem) reminderMark('HOF_REMINDER_QUIET', slot, today);
      else if (hour === slot.until - 1 && reminderMarks('HOF_REMINDER_QUIET')[slot.name] !== today) {
        text = reminderCannotCheck(slot, problem);
      }
    }
    if (text) reminderSend(slot, today, text);
  } finally {
    lock.releaseLock();
  }
}

function reminderFetch(now) {
  const res = UrlFetchApp.fetch(REMINDER_FEED_URL + '?t=' + now, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('The website answered ' + res.getResponseCode() + '.');
  let data = null;
  try { data = JSON.parse(res.getContentText()); } catch (e) { /* reported below */ }
  if (!data || !Array.isArray(data.blocks) || !Date.parse(data.lastSynced)) {
    throw new Error('The calendar file is not in the expected format.');
  }
  const isDate = /^\d{4}-\d\d-\d\d$/;
  const blocks = data.blocks.filter(function (b) {
    return b && b.source && isDate.test(b.start) && isDate.test(b.end) && b.end >= b.start;
  });
  return { lastSynced: data.lastSynced, blocks: reminderConfirm(blocks) };
}

// Adds the confirmed stays. Where the guest's shared calendar entry runs past checkout,
// the extra nights become a `leftover`: blocked, but nobody has said why.
function reminderConfirm(blocks) {
  return REMINDER_CONFIRMED.reduce(function (result, c) {
    const split = [];
    result.forEach(function (b) {
      if (b.source !== REMINDER_SHARED || b.start !== c.start || b.end <= c.end) { split.push(b); return; }
      split.push({ start: c.start, end: c.end, source: b.source }, { start: c.end, end: b.end, source: b.source, leftover: true });
    });
    if (!reminderFind(split, c)) split.push({ start: c.start, end: c.end, source: c.source, confirmed: true });
    return split;
  }, blocks);
}

function reminderFind(list, b) {
  return list.filter(function (x) { return x.start === b.start && x.end === b.end && x.source === b.source; })[0];
}

// Booking.com drops a stay from its feed during or just after arrival day, long before
// checkout, so channel stays are remembered. One that disappears earlier may be
// cancelled, moved, or still active (Booking.com can stop listing dates that also reach it
// from the shared calendar). It is kept only as `withdrawn`, to explain a shared calendar
// entry on those dates.
function reminderRemember(blocks, today) {
  const props = PropertiesService.getScriptProperties();
  const before = props.getProperty('HOF_REMINDER_STAYS') || '[]';
  const oldest = reminderAddDays(today, -REMINDER_KEEP_DAYS);
  const furthest = reminderAddDays(today, REMINDER_AHEAD_DAYS);
  const kept = JSON.parse(before).filter(function (b) { return b.end >= oldest; });
  blocks.forEach(function (b) {
    const relevant = b.end > b.start && b.end >= today && b.start <= furthest;
    if (relevant && b.source !== REMINDER_SHARED && !reminderFind(kept, b)) {
      kept.push({ start: b.start, end: b.end, source: b.source });
    }
  });
  kept.forEach(function (b) {
    if (reminderFind(blocks, b)) delete b.withdrawn;
    else if (b.start > today && !b.withdrawn) b.withdrawn = today;
  });
  const after = JSON.stringify(kept);
  if (after !== before) props.setProperty('HOF_REMINDER_STAYS', after);

  return blocks.concat(kept.filter(function (b) { return !reminderFind(blocks, b); }).map(function (b) {
    return { start: b.start, end: b.end, source: b.source, gone: !b.withdrawn, withdrawn: b.withdrawn };
  }));
}

// Per slot, the last date something happened: { morning: '2026-12-22', ... }
function reminderMarks(property) {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty(property) || '{}');
}

function reminderMark(property, slot, date) {
  const marks = reminderMarks(property);
  if (marks[slot.name] === date) return;
  marks[slot.name] = date;
  PropertiesService.getScriptProperties().setProperty(property, JSON.stringify(marks));
}

// Marked as sent first, so a crash or timeout can never cause a duplicate. The mark is
// removed only when Telegram definitely refused the message, so the next check retries.
function reminderSend(slot, today, text) {
  const payload = {
    chat_id: requiredProperty('TELEGRAM_CHAT_ID'),
    text: text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true }
  };
  reminderMark('HOF_REMINDER_SENT', slot, today);
  try {
    callTelegram('sendMessage', payload);
  } catch (e) {
    if (/^(Telegram error|Missing Script Property)/.test(e.message)) {
      reminderMark('HOF_REMINDER_SENT', slot, '');
    }
    throw e;
  }
  console.log('Sent the ' + slot.name + ' reminder for ' + today + '.');
}

// ===== Messages =====

function reminderEvening(feed, today, now) {
  const day = reminderAddDays(today, 1);
  const d = reminderDay(feed.blocks, day);
  if (!d.arriving.length && !d.mayArrive && !d.unclear.length) return null;
  const title = d.arriving.length ? "TOMORROW'S ARRIVAL" : d.mayArrive ? 'TOMORROW: POSSIBLE ARRIVAL' : 'TOMORROW: UNCLEAR ENTRY';
  const lines = ['🌙 <b>' + title + '</b>', reminderDate(day)];
  if (d.mayArrive || (d.arriving.length && d.ending.length)) lines.push('', reminderTurnover(d));
  if (d.mayArrive) {
    lines.push('', '📤 <b>Checkout tomorrow by 12 noon</b>');
    reminderPush(lines, d.leaving.map(reminderStay), reminderLeavingNotes(d));
  }
  return lines.concat(reminderArrival(d), reminderUnclear(d), reminderFooter(feed, now)).join('\n');
}

function reminderMorning(feed, today, now) {
  const d = reminderDay(feed.blocks, today);
  const what = [];
  if (d.leaving.length) what.push(d.ending.length ? 'DEPARTURE' : 'POSSIBLE DEPARTURE');
  if (d.arriving.length) what.push('ARRIVAL');
  if (d.mayArrive) what.push('POSSIBLE ARRIVAL');
  if (!what.length && d.unclear.length) what.push('UNCLEAR ENTRY');
  if (!what.length) return null;
  const lines = ['☀️ <b>TODAY: ' + what.join(' AND ') + '</b>', reminderDate(today)];
  if (d.mayArrive || (d.arriving.length && d.ending.length)) lines.push('', reminderTurnover(d));
  if (d.leaving.length) {
    lines.push('', '📤 <b>Checkout by 12 noon</b>');
    reminderPush(lines, d.leaving.map(reminderStay), reminderLeavingNotes(d));
  }
  return lines.concat(reminderArrival(d), reminderUnclear(d), reminderFooter(feed, now)).join('\n');
}

function reminderReview(feed, today, now) {
  const d = reminderDay(feed.blocks, today);
  if (!d.leaving.length) return null;
  const lines = ['⭐ <b>REVIEW REMINDER</b>', reminderDate(today), '',
    d.ending.length ? 'Checkout was 12 noon for:' : 'This stay may have ended at 12 noon:'];
  const notes = reminderLeavingNotes(d);
  if (d.arriving.length && reminderMayStayOn(d)) {
    notes.push('Another entry starts today. If the same guest is staying on, wait until they leave.');
  }
  reminderPush(lines, d.leaving.map(reminderStay), notes);

  const sources = reminderReviewSources(d);
  if (sources.length > 1) lines.push('', 'It is unclear how this guest booked. Use only the one that matches.');
  sources.forEach(function (source) {
    const text = reminderReviewText(source);
    if (!text) { lines.push('', 'No review text is set up for ' + reminderEscape(source) + '.'); return; }
    lines.push('', '<b>' + (source === REMINDER_SHARED ? 'Facebook or direct guest' : source + ' guest') + '</b> (tap to copy, add the name):',
      '<pre>' + reminderEscape(text) + '</pre>');
  });
  if (sources.length === 1 && sources[0] === REMINDER_SHARED) {
    lines.push('', 'Only for Facebook or direct guests. If they booked on Booking.com or Airbnb, ask for a review there instead.');
  }
  return lines.concat(reminderFooter(feed, now)).join('\n');
}

function reminderReviewText(source) {
  const thanks = 'Hi [name]! Thank you for choosing Home of France for your Tagaytay getaway. We hope you had a lovely stay. ';
  const why = 'It helps future guests and helps us keep improving.\n\nThe Home of France Team';
  if (source === 'Booking.com' || source === 'Airbnb') {
    return thanks + 'When you have a minute, would you leave an honest review on ' + source + '? ' + why;
  }
  if (source === REMINDER_SHARED) {
    return thanks + 'When you have a minute, would you leave us an honest Google review? Open this link, then choose Reviews: ' +
      REMINDER_REVIEW_URL + '\n\n' + why;
  }
  return null;
}

function reminderCannotCheck(slot, problem) {
  const what = { morning: "today's arrivals and departures", review: "today's checkouts", evening: "tomorrow's arrivals" };
  return '⚠️ <b>COULD NOT CHECK THE CALENDAR</b>\n\nI could not confirm ' + what[slot.name] + '. ' +
    reminderEscape(problem) + '\n\nPlease check Booking.com, Airbnb and the shared calendar yourself.';
}

function reminderArrival(d) {
  if (!d.arriving.length) return [];
  const lines = ['', '📥 <b>Check-in from 2 PM</b> (self check-in after 6 PM)'];
  const notes = reminderStayNotes(d.arriving, d.arrivingOverlaps, d.arrivingWithdrawn);
  if (d.chainEnd) {
    notes.push('More back-to-back entries until ' + reminderDate(d.chainEnd) + '. This may be one longer stay or several guests.');
  }
  reminderPush(lines, d.arriving.map(reminderStay), notes);
  return lines;
}

function reminderUnclear(d) {
  if (!d.unclear.length) return [];
  return ['', '❓ <b>Unclear calendar entry</b>',
    'An entry on ' + reminderDate(d.date) + ' has no overnight stay (' + d.unclear.map(reminderSource).join(', ') +
    '). It may be a note, a day visit or a wrong end date. Please check the calendar.'];
}

function reminderTurnover(d) {
  if (d.mayArrive) {
    return '🔁 <b>POSSIBLE SAME-DAY TURNOVER</b>\nA stay ends, but another entry covers that night. It is not known why: ' +
      'someone may arrive, the same guest may be staying on, or the dates may be closed. Please check, and be ready to clean from 12 noon.';
  }
  return reminderMayStayOn(d)
    ? '🔁 <b>POSSIBLE SAME-DAY TURNOVER</b>\nOne entry ends and another starts. Clean between 12 noon and 2 PM, unless the same guest is staying on.'
    : '🔁 <b>SAME-DAY TURNOVER</b>\nClean between 12 noon checkout and 2 PM check-in.';
}

function reminderFooter(feed, now) {
  const hours = Math.floor(reminderAge(feed, now));
  const lines = ['', '🕐 Calendar updated ' + reminderStamp(Date.parse(feed.lastSynced))];
  if (hours >= REMINDER_OLD_HOURS) {
    lines.push('⚠️ That is ' + hours + ' hours old. Newer bookings or cancellations may be missing.');
  }
  lines.push('The calendar has dates only, no guest names. Check the booking for details, and ignore this if you closed these dates yourself.');
  return lines;
}

function reminderStay(s) {
  const nights = reminderNights(s);
  return reminderDate(s.start) + ' to ' + reminderDate(s.end) + ' (' + nights + (nights === 1 ? ' night' : ' nights') +
    ')\nSource: ' + reminderSource(s);
}

function reminderSource(s) {
  const shared = s.sources.indexOf(REMINDER_SHARED) !== -1;
  const names = s.sources.filter(function (x) { return x !== REMINDER_SHARED; }).sort();
  if (shared) names.push(names.length ? 'shared calendar' : 'shared calendar (Facebook or direct)');
  return reminderEscape(names.join(' + '));
}

function reminderLeavingNotes(d) {
  const notes = reminderStayNotes(d.leaving, d.leavingOverlaps, d.leavingWithdrawn);
  if (d.runsPast && !d.mayArrive) {
    notes.push('Another entry runs past today, so the guest may not be leaving yet.');
  }
  return notes;
}

function reminderStayNotes(stays, overlaps, withdrawn) {
  const notes = [];
  if (stays.length > 1 || overlaps.length) {
    notes.push('Entries overlap' + (overlaps.length ? ' (also ' + overlaps.map(function (s) {
      return reminderDate(s.start) + ' to ' + reminderDate(s.end) + ', ' + reminderSource(s);
    }).join('; ') + ')' : '') + '. This may be one stay entered twice or a double booking. Please check.');
  }
  if (stays.some(function (s) { return reminderNights(s) >= REMINDER_LONG_NIGHTS; })) {
    notes.push('This is a long entry, so it may be dates you closed.');
  }
  stays.concat(overlaps).filter(function (s) { return s.confirmed; }).forEach(function (s) {
    notes.push('The ' + reminderDate(s.start) + ' to ' + reminderDate(s.end) + ' stay was active on Booking.com when checked on ' +
      reminderDate(REMINDER_CONFIRMED_ON) + ', but its feed does not list it. Check it is still active.');
  });
  if (stays.some(function (s) { return s.leftover; })) {
    notes.push('The shared calendar still blocks this after a Booking.com guest was due to leave. It is not known whether anyone stayed that night.');
  }
  const gone = [];
  stays.concat(overlaps).forEach(function (s) {
    s.gone.forEach(function (source) { if (gone.indexOf(source) === -1) gone.push(source); });
  });
  gone.forEach(function (source) {
    notes.push('This stay is no longer in the ' + reminderEscape(source) + ' feed. That is normal after arrival day, but check it was not cancelled.');
  });
  withdrawn.forEach(function (b) {
    notes.push(reminderEscape(b.source) + ' listed ' + reminderDate(b.start) + ' to ' + reminderDate(b.end) + ' until ' +
      reminderDate(b.withdrawn) + '. It may be cancelled, moved, or still active. Check ' + reminderEscape(b.source) + '.');
  });
  return notes;
}

function reminderPush(lines, stays, notes) {
  stays.forEach(function (s) { lines.push(s); });
  notes.forEach(function (n) { lines.push('⚠️ ' + n); });
}

// ===== Reading the calendar =====

// There is one unit, so everything starting on a date is treated as one arrival, and
// everything ending on it as one departure, however many entries describe it.
function reminderDay(blocks, date) {
  const stays = reminderMerge(blocks.filter(function (b) { return b.end > b.start && !b.withdrawn && !b.leftover; }));
  const leftovers = reminderMerge(blocks.filter(function (b) { return b.leftover; })).filter(function (l) {
    return !stays.some(function (s) { return s.start === l.start; }); // a real entry explains those nights
  });
  const arriving = stays.filter(function (s) { return s.start === date; });
  const ending = stays.filter(function (s) { return s.end === date; });
  function touches(group, s) {
    return group.some(function (g) { return s.start < g.end && s.end > g.start; });
  }
  function overlapping(group) {
    return stays.filter(function (s) { return group.indexOf(s) === -1 && touches(group, s); });
  }
  // Only a shared calendar entry can be a channel booking under another name.
  function withdrawnFrom(group) {
    if (!group.every(reminderSharedOnly)) return [];
    return blocks.filter(function (b) { return b.withdrawn && touches(group, b); });
  }
  // A stay that left its channel's feed may still be active. If a longer shared calendar
  // entry covers it, its checkout would otherwise go unnoticed.
  const dropped = blocks.filter(function (b) {
    return b.withdrawn && b.end === date && stays.some(function (s) {
      return reminderSharedOnly(s) && s.start < b.end && s.end > date;
    });
  });
  const replaced = withdrawnFrom(ending);
  const leaving = ending.concat(reminderMerge(dropped), leftovers.filter(function (l) { return l.end === date; }));
  const leavingOverlaps = overlapping(leaving);
  function coversNight(s) { return s.start <= date && s.end > date; }
  const runsPast = leavingOverlaps.concat(leftovers).some(coversNight);
  const occupied = stays.concat(leftovers).some(coversNight);
  return {
    date: date,
    arriving: arriving,
    ending: ending,   // stays the calendar still shows
    leaving: leaving, // those, plus any that may have ended without the calendar saying so
    runsPast: runsPast,
    mayArrive: ending.length > 0 && !arriving.length && runsPast,
    arrivingOverlaps: overlapping(arriving),
    leavingOverlaps: leavingOverlaps,
    arrivingWithdrawn: withdrawnFrom(arriving),
    leavingWithdrawn: replaced.concat(dropped.filter(function (b) { return replaced.indexOf(b) === -1; })),
    chainEnd: reminderChainEnd(stays, arriving),
    // Beside a real stay, a zero-night entry is almost always a note about that stay.
    unclear: occupied ? [] : reminderMerge(blocks.filter(function (b) { return b.start === date && b.end === date; }))
  };
}

function reminderMerge(blocks) {
  const byDates = {};
  blocks.forEach(function (b) {
    const key = b.start + b.end;
    const stay = byDates[key] = byDates[key] || { start: b.start, end: b.end, sources: [], gone: [] };
    if (stay.sources.indexOf(b.source) === -1) stay.sources.push(b.source);
    if (b.gone) stay.gone.push(b.source);
    if (b.confirmed) stay.confirmed = true;
    if (b.leftover) stay.leftover = true;
  });
  return Object.keys(byDates).sort().map(function (k) { return byDates[k]; });
}

// Last date of shared calendar entries that follow on without a gap, or null.
function reminderChainEnd(stays, arriving) {
  if (arriving.length !== 1 || !reminderSharedOnly(arriving[0])) return null;
  let end = arriving[0].end;
  for (let next; (next = stays.filter(function (s) { return s.start === end && reminderSharedOnly(s); })[0]);) end = next.end;
  return end === arriving[0].end ? null : end;
}

function reminderSharedOnly(s) {
  return s.sources.length === 1 && s.sources[0] === REMINDER_SHARED;
}

// A new channel booking is a new reservation. A shared calendar entry may be an extension.
function reminderMayStayOn(d) {
  return d.arriving.every(reminderSharedOnly);
}

// How the departing guest may have booked. A shared calendar copy of a channel stay with
// the same dates does not count as a separate possibility.
function reminderReviewSources(d) {
  const found = [];
  function add(source) { if (found.indexOf(source) === -1) found.push(source); }
  d.leaving.concat(d.leavingOverlaps).forEach(function (s) {
    const channels = s.sources.filter(function (x) { return x !== REMINDER_SHARED; });
    if (channels.length) channels.forEach(add);
    else if (d.leaving.indexOf(s) !== -1) add(REMINDER_SHARED);
  });
  d.leavingWithdrawn.forEach(function (b) { add(b.source); });
  return found.sort();
}

// ===== Dates and text =====

// Manila is UTC+8 all year. Returns e.g. 2026-12-22T19:00:00.000Z, read as Manila time.
function reminderManila(ms) {
  return new Date(ms + 8 * 3600000).toISOString();
}

function reminderAddDays(date, n) {
  return new Date(Date.parse(date) + n * REMINDER_DAY_MS).toISOString().slice(0, 10);
}

function reminderNights(s) {
  return Math.round((Date.parse(s.end) - Date.parse(s.start)) / REMINDER_DAY_MS);
}

function reminderAge(feed, now) {
  return (now - Date.parse(feed.lastSynced)) / 3600000;
}

function reminderDate(date) {
  const d = new Date(Date.parse(date));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
}

function reminderStamp(ms) {
  const t = reminderManila(ms);
  const hour = Number(t.slice(11, 13));
  return reminderDate(t.slice(0, 10)) + ', ' + (hour % 12 || 12) + t.slice(13, 16) + (hour < 12 ? ' AM' : ' PM') + ' PHT';
}

function reminderEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ===== Run by hand =====

// Logs what would be sent today and over the next 7 days. Sends and saves nothing.
function previewReminders() {
  const now = Date.now();
  const feed = reminderFetch(now);
  for (let i = 0; i <= 7; i++) {
    const day = reminderAddDays(reminderManila(now).slice(0, 10), i);
    REMINDER_SLOTS.forEach(function (slot) {
      const text = slot.build(feed, day, now);
      if (text) console.log('--- ' + reminderDate(day) + ', ' + slot.name + ' ---\n' + text);
    });
  }
  console.log('End of preview. Nothing was sent.');
}

// Starts the reminders. Safe to run again.
function installReminders() {
  requiredProperty('TELEGRAM_BOT_TOKEN');
  requiredProperty('TELEGRAM_CHAT_ID');
  uninstallReminders();
  ScriptApp.newTrigger('checkReminders').timeBased().everyMinutes(30).create();
  console.log('Reminders are on.');
}

// Stops the reminders. The Booking.com email check is not affected.
function uninstallReminders() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkReminders') ScriptApp.deleteTrigger(t);
  });
}
