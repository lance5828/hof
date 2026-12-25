# Daily reminders in Telegram

Sends arrival, departure and review reminders to the owner's existing Telegram chat. Runs as a
second file in the same private Apps Script project as the Booking.com email alerts.

- **Project:** "Home of France - Booking alerts" at https://script.google.com/home
- **Needs:** `callTelegram()` and `requiredProperty()` from that project's `Code.gs` (`automation/gmail-telegram/`)
- **Data:** https://hofstaycation.com/data/synced-blocks.json (dates and source only, never guest names)
- **Testing:** `npx vitest run automation`

## What it sends (Manila time)

| When | Message | Keeps trying until |
| --- | --- | --- |
| About 7 PM | Tomorrow's arrival | 11 PM |
| About 7 AM | Today's departure and arrival, with same-day turnovers highlighted | 12 noon |
| About 1 PM, checkout days | Review reminder with text to copy | 6 PM |

It checks every 30 minutes, so a message can arrive up to 30 minutes after the hour. Days with nothing
to report are silent, and each message is sent at most once a day. If every check in a slot fails, or
only finds an empty calendar over 24 hours old, it sends one "could not check" message instead.

## Install

1. Open the project above. Do not open Project Settings: that page displays the bot token.
2. In the editor, next to **Files**, choose **+**, then **Script**, and name it `Reminders`.
3. Replace everything in the new file with the contents of `Reminders.gs`. Leave `Code.gs` and `appsscript.json` as they are.
4. Save (Ctrl+S).
5. Choose `previewReminders` in the function list and press **Run**. The log shows the coming week. Nothing is sent.
6. Choose `installReminders` and press **Run**. The log should say "Reminders are on."
   If it is run during one of the times above, a due reminder arrives within 30 minutes.
7. In **Triggers** (clock icon), check there is one `checkReminders` and still one `checkBookingEmails`.

No new permissions are needed. The existing ones for external requests and triggers cover it.
To stop the reminders, run `uninstallReminders`. The email alerts keep running.

## How it reads the calendar

- **Channel stays are remembered.** Booking.com drops a stay from its feed during or just after arrival day,
  so at checkout the file no longer shows it. The script remembers it and says it has left the feed.
- **Bookings that leave a channel before arrival day** may be cancelled, moved, or still active: Booking.com can
  stop listing dates that also reach it from the shared calendar. Nothing is sent for them on their own, but
  if a shared calendar entry covers the same nights, the message says so and offers both review texts.
  When such a stay ends inside a longer shared calendar entry, its checkout is reported as possible.
- **Stays confirmed by hand.** `REMINDER_CONFIRMED` in `Reminders.gs` lists stays that were active on Booking.com
  although its feed dropped them, and whose shared calendar entry the owner confirmed is the same guest. If that
  entry runs past checkout, the extra nights are reported as unexplained. Dates and source only, never names: this repository is public. If one is
  cancelled, delete it there and paste the file again.
- **A checkout while another entry covers the night** is sent as a possible turnover, because the calendar cannot
  say whether someone arrives, stays on, or the dates are closed.
- **One unit, one arrival.** Entries with the same dates are merged. Entries that overlap but disagree are
  shown with a "may be a double booking" warning.
- **`Facebook Messenger` is the shared Google Calendar.** It can be a guest or closed dates, so back-to-back
  entries are "possible" turnovers, and entries of 7 nights or more are flagged as possibly closed dates.
- **Zero-night entries** are ignored beside a real stay. On their own they are reported as unclear.
- **Old data:** every message shows when the calendar was updated, with a warning from 6 hours.

## Limits

- A Booking.com stay that enters and leaves the feed between two checks is missed.
- A booking that enters the file after a day's message has gone out is not sent again. The separate
  new-booking alert covers Booking.com, Airbnb and Agoda.
- If the connection to Telegram drops mid-send, delivery is unknown. The reminder is not repeated, to avoid
  a duplicate. The failure appears under **Executions**.
- Only changes made after installing are remembered. `previewReminders` does not use the memory at all.
- The email check and the reminders share one lock. If they coincide, the email check waits for its next run,
  5 minutes later.
- Agoda has no review text yet, and the message says so.
- The Google link opens the listing, not the review form.

## Script Properties

`HOF_REMINDER_SENT`, `HOF_REMINDER_QUIET` and `HOF_REMINDER_STAYS` are managed by the script. Leave them alone.
