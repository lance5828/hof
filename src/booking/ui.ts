// Booking dialog: the same 3-step flow, events and endpoints as the old js/script.js.
// Pure maths lives in pricing.ts. The dialog markup is re-rendered on every page (Astro swaps
// <body>), so the dialog is wired the first time it opens on each page; triggers use one
// delegated listener.
// flatpickr (the heaviest part) loads on first intent to book, not with the page.
import type { Instance as Picker } from 'flatpickr/dist/types/instance';
import 'flatpickr/dist/flatpickr.min.css';
import {
  addDays, bookingPayload, calc, canCheckIn, canCheckOut, peso, priceRows, rangeOverlapsBlocked,
  toLocalDateStr, MAX_EXTRA_TOWELS, MAX_GUESTS, type BlockedRange, type Promo,
} from './pricing';
import { startScroll, stopScroll } from '../engine';

const FORMSPREE_ENDPOINT = 'https://formspree.io/f/xykqnwpl';
const TELEGRAM_NOTIFY_ENDPOINT = 'https://hof-notify.hofstaycation.workers.dev/';
const PROMO_VALIDATE_ENDPOINT = 'https://hof-notify.hofstaycation.workers.dev/promo';

type W = Window & { gtag?: (...a: unknown[]) => void; fbq?: (...a: unknown[]) => void };
const track = (ga: string, fb: [string, string]) => {
  const w = window as W;
  try { w.gtag?.('event', ga); } catch { /* analytics never blocks booking */ }
  try { w.fbq?.(fb[0], fb[1]); } catch { /* same */ }
};

const state = {
  step: 1 as 1 | 2 | 3,
  submitted: false,
  checkin: '',
  checkout: '',
  guests: 1,
  addons: { extraTowels: 0, parking: false },
  name: '', email: '', phone: '', refNo: '', fbName: '',
  payMethod: 'gcash' as 'gcash' | 'card',
  promoCode: '',
  promoApplied: null as Promo | null,
};

let blocked: BlockedRange[] = [];
let availability: Promise<void> | null = null;
function loadAvailability() {
  availability ??= Promise.all([
    fetch('/data/manual-blocks.json').then((r) => r.json()).catch(() => ({ blocks: [] })),
    fetch('/data/synced-blocks.json').then((r) => r.json()).catch(() => ({ blocks: [] })),
  ]).then(([m, s]) => { blocked = [...(m.blocks || []), ...(s.blocks || [])]; }).catch(() => { blocked = []; });
  return availability;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const quote = () => calc({ checkin: state.checkin, checkout: state.checkout, guests: state.guests, addons: state.addons, promo: state.promoApplied });

function showError(id: string, msg: string) { const el = $(id); el.textContent = msg; el.hidden = false; }
function clearError(id: string) { const el = document.getElementById(id); if (el) el.hidden = true; }

function renderRows(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const c = quote();
  el.replaceChildren();
  const rows = priceRows(c, state.guests);
  if (!rows.length) {
    if (id === 'bk-prices-1') { const p = document.createElement('p'); p.className = 'bk__empty'; p.textContent = 'Select your dates to see the total.'; el.append(p); }
    return;
  }
  for (const r of rows) {
    const div = document.createElement('div');
    div.className = 'bk__row' + (r.tone ? ` bk__row--${r.tone}` : '');
    const a = document.createElement('span'); a.textContent = r.label;
    const b = document.createElement('span'); b.textContent = r.value;
    div.append(a, b);
    el.append(div);
  }
}

function fmtDate(d: string) {
  if (!d) return '';
  return new Date(d + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function render() {
  if (!document.getElementById('booking')) return;
  const c = quote();
  const done = state.submitted;
  const names = { 1: 'Details', 2: 'Payment', 3: 'Proof' } as const;
  $('bk-step').textContent = done ? 'Sent' : `Step ${state.step} of 3 · ${names[state.step]}`;
  $('bk-fill').style.scale = `${done ? 1 : state.step / 3} 1`;
  (['bk-1', 'bk-2', 'bk-3', 'bk-done'] as const).forEach((id) => { $(id).hidden = true; });
  $(done ? 'bk-done' : `bk-${state.step}`).hidden = false;

  $('bk-guests').textContent = String(state.guests);
  $('bk-towels').textContent = String(state.addons.extraTowels);
  const deposit = c.valid ? peso(c.deposit) : 'Pick dates';
  const balance = c.valid ? peso(c.balance) : '';
  ['bk-deposit-1', 'bk-deposit-2', 'bk-deposit-3'].forEach((id) => { $(id).textContent = deposit; });
  $('bk-balance-2').textContent = balance;
  const nightsWord = c.nights > 1 ? ' nights' : ' night';
  $('bk-parking-hint').textContent = c.valid && c.nights > 0 ? `₱500 × ${c.nights}${nightsWord}` : '₱500 / night';
  renderRows('bk-prices-1');
  renderRows('bk-prices-2');

  // Promo feedback sits outside the c.valid branch: guests often type a code before dates.
  const ok = $('bk-promo-ok');
  if (state.promoApplied) {
    ok.hidden = false;
    ok.textContent = c.promoDiscount > 0
      ? `${state.promoApplied.code} applied: ${state.promoApplied.percent}% off (−${peso(c.promoDiscount)})`
      : `${state.promoApplied.code} applied: ${state.promoApplied.percent}% off your stay`;
  } else ok.hidden = true;

  if (done) {
    $('bk-first').textContent = state.name.trim().split(/\s+/)[0] || 'traveller';
    $('bk-d-dates').textContent = state.checkin && state.checkout && c.nights > 0
      ? `${fmtDate(state.checkin)} to ${fmtDate(state.checkout)} · ${c.nights}${nightsWord}` : '';
    $('bk-d-guests').textContent = String(state.guests);
    $('bk-d-total').textContent = c.valid ? peso(c.total) : '';
    $('bk-d-deposit').textContent = deposit;
    $('bk-d-balance').textContent = balance;
  }
}

// ---------- open / close with a focus trap ----------
let opener: HTMLElement | null = null;
function focusables(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.offsetParent !== null || el === document.activeElement);
}
function onKey(e: KeyboardEvent) {
  const dlg = document.getElementById('booking');
  if (!dlg || dlg.hidden) return;
  if (e.key === 'Escape') {
    if (document.querySelector('.flatpickr-calendar.open')) return; // let flatpickr close first
    e.preventDefault(); closeBooking(); return;
  }
  if (e.key !== 'Tab') return;
  const f = focusables(dlg.querySelector('.bk__panel') as HTMLElement);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export function openBooking(from?: HTMLElement | null) {
  const dlg = document.getElementById('booking');
  if (!dlg) return;
  opener = from ?? (document.activeElement as HTMLElement);
  state.step = 1;
  state.submitted = false;
  dlg.hidden = false;
  requestAnimationFrame(() => dlg.classList.add('is-open'));
  document.documentElement.classList.add('is-booking');
  document.body.style.overflow = 'hidden';
  stopScroll();
  void wire();
  render();
  (dlg.querySelector('.bk__panel') as HTMLElement).focus();
  track('begin_checkout', ['track', 'InitiateCheckout']);
}

export function closeBooking() {
  const dlg = document.getElementById('booking');
  if (!dlg) return;
  dlg.classList.remove('is-open');
  document.documentElement.classList.remove('is-booking');
  document.body.style.overflow = '';
  startScroll();
  setTimeout(() => { if (!dlg.classList.contains('is-open')) dlg.hidden = true; }, 400);
  opener?.focus();
}

// ---------- steps ----------
function goNext() {
  clearError('bk-error-1');
  const c = quote();
  if (!state.checkin || !state.checkout) return showError('bk-error-1', 'Please choose your check-in and check-out dates.');
  if (c.nights <= 0) return showError('bk-error-1', 'Check-out must be after check-in.');
  if (rangeOverlapsBlocked(blocked, state.checkin, state.checkout)) return showError('bk-error-1', 'Sorry, some of those dates are already booked. Please choose different dates.');
  if (!state.name.trim()) return showError('bk-error-1', 'Please enter your full name.');
  if (!/.+@.+\..+/.test(state.email)) return showError('bk-error-1', 'Please enter a valid email address.');
  if (state.phone.replace(/\D/g, '').length < 7) return showError('bk-error-1', 'Please enter a valid mobile number.');
  state.step = 2;
  render();
  focusPane();
  track('add_booking_info', ['trackCustom', 'AddBookingInfo']);
  track('add_payment_info', ['track', 'AddPaymentInfo']);
}
function goBack() {
  state.step = (Math.max(1, state.step - 1)) as 1 | 2 | 3;
  clearError('bk-error-2'); clearError('bk-error-3');
  render();
  focusPane();
}
function payNext() {
  if (state.payMethod !== 'gcash') return; // card is disabled (coming soon)
  clearError('bk-error-2');
  state.step = 3;
  render();
  focusPane();
}
function focusPane() {
  const pane = document.getElementById(`bk-${state.step}`);
  pane?.querySelector<HTMLElement>('.bk__title')?.setAttribute('tabindex', '-1');
  pane?.querySelector<HTMLElement>('.bk__title')?.focus();
  document.querySelector('.bk__panel')?.scrollTo({ top: 0 });
}

function setPayMethod(m: 'gcash' | 'card') {
  state.payMethod = m;
  $('bk-tab-gcash').setAttribute('aria-selected', String(m === 'gcash'));
  $('bk-tab-card').setAttribute('aria-selected', String(m === 'card'));
  $('bk-gcash').hidden = m !== 'gcash';
  $('bk-card').hidden = m !== 'card';
  $('bk-paid').hidden = m !== 'gcash';
  clearError('bk-error-2');
}

async function applyPromo() {
  clearError('bk-promo-error');
  if (!state.promoCode.trim()) { state.promoApplied = null; render(); return; }
  const btn = $<HTMLButtonElement>('bk-promo-apply');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    const res = await fetch(PROMO_VALIDATE_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: state.promoCode }) });
    if (!res.ok) throw new Error(`promo endpoint returned ${res.status}`);
    const result = await res.json();
    if (!result.valid) { state.promoApplied = null; showError('bk-promo-error', "That code isn’t valid or has expired."); }
    else state.promoApplied = { code: result.code, percent: result.percent };
  } catch {
    // Network or Worker failure: say so rather than calling a good code invalid.
    state.promoApplied = null;
    showError('bk-promo-error', "Couldn’t check that code right now. Please try again.");
  } finally {
    btn.disabled = false;
    btn.textContent = label;
    render();
  }
}

async function submitBooking() {
  clearError('bk-error-3');
  if (!state.refNo.trim()) return showError('bk-error-3', 'Please enter your GCash reference number.');
  if (!state.fbName.trim()) return showError('bk-error-3', 'Please enter your Facebook name so we can find you on Messenger.');
  const data = bookingPayload(state, quote());

  // Instant Telegram push: best-effort, never blocks the booking.
  fetch(TELEGRAM_NOTIFY_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(() => {});

  const fd = new FormData();
  fd.append('_subject', 'New booking request: Home of France');
  Object.entries(data).forEach(([k, v]) => fd.append(k, String(v)));

  const btn = $<HTMLButtonElement>('bk-submit');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Submitting…';
  try {
    const res = await fetch(FORMSPREE_ENDPOINT, { method: 'POST', body: fd, headers: { Accept: 'application/json' } });
    if (res.ok) {
      state.submitted = true;
      render();
      focusPane();
      $('bk-done').querySelector<HTMLElement>('.bk__title')?.focus();
      track('generate_lead', ['track', 'Lead']);
    } else showError('bk-error-3', 'Something went wrong sending your booking. Please try again, or message us on Facebook.');
  } catch {
    showError('bk-error-3', 'Something went wrong sending your booking. Please try again, or message us on Facebook.');
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

// ---------- wiring ----------
let pickers: Picker[] = [];
let pickerLib: Promise<typeof import('flatpickr')> | null = null;
const loadPicker = () => (pickerLib ??= import('flatpickr'));
async function wire() {
  const dlg = document.getElementById('booking');
  if (!dlg || dlg.dataset.wired) return;
  dlg.dataset.wired = '1';
  pickers.forEach((p) => p.destroy());
  pickers = [];

  const bind = (id: string, key: 'name' | 'email' | 'phone' | 'refNo' | 'fbName') => {
    const el = $<HTMLInputElement>(id);
    el.value = state[key];
    el.addEventListener('input', () => { state[key] = el.value; });
  };
  bind('bk-name', 'name'); bind('bk-email', 'email'); bind('bk-phone', 'phone'); bind('bk-ref', 'refNo'); bind('bk-fb', 'fbName');

  const setTowels = (n: number) => { state.addons.extraTowels = Math.min(MAX_EXTRA_TOWELS, Math.max(0, n)); render(); };
  $('bk-towels-minus').addEventListener('click', () => setTowels(state.addons.extraTowels - 1));
  $('bk-towels-plus').addEventListener('click', () => setTowels(state.addons.extraTowels + 1));
  const parking = $<HTMLInputElement>('bk-parking'); parking.checked = state.addons.parking;
  parking.addEventListener('change', () => { state.addons.parking = parking.checked; render(); });

  $('bk-minus').addEventListener('click', () => { state.guests = Math.max(1, state.guests - 1); render(); });
  $('bk-plus').addEventListener('click', () => { state.guests = Math.min(MAX_GUESTS, state.guests + 1); render(); });

  const promo = $<HTMLInputElement>('bk-promo'); promo.value = state.promoCode;
  promo.addEventListener('input', () => { state.promoCode = promo.value; });
  promo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo(); } });
  $('bk-promo-apply').addEventListener('click', applyPromo);

  $('bk-1').addEventListener('submit', (e) => { e.preventDefault(); goNext(); });
  $('bk-3').addEventListener('submit', (e) => { e.preventDefault(); submitBooking(); });
  $('bk-paid').addEventListener('click', payNext);
  $('bk-tab-gcash').addEventListener('click', () => setPayMethod('gcash'));
  $('bk-tab-card').addEventListener('click', () => setPayMethod('card'));
  dlg.querySelectorAll('[data-bk-back]').forEach((b) => b.addEventListener('click', goBack));
  dlg.querySelectorAll('[data-bk-close]').forEach((b) => b.addEventListener('click', closeBooking));
  setPayMethod(state.payMethod);

  const [{ default: flatpickr }] = await Promise.all([loadPicker(), loadAvailability()]);
  const today = toLocalDateStr(new Date());
  const common = { dateFormat: 'Y-m-d', altInput: true, altInputClass: 'bk__input', altFormat: 'M j, Y', minDate: today, disableMobile: true };
  // Dates picked earlier may have been booked since.
  if (state.checkin && !canCheckIn(blocked, state.checkin)) state.checkin = '';
  if (state.checkout && !canCheckOut(blocked, state.checkin, state.checkout)) state.checkout = '';
  const checkout = flatpickr($('bk-checkout'), {
    ...common,
    disable: [(d: Date) => !canCheckOut(blocked, state.checkin, toLocalDateStr(d))],
    defaultDate: state.checkout || undefined,
    onChange: (_d, str) => { state.checkout = str; render(); },
  });
  const checkin = flatpickr($('bk-checkin'), {
    ...common,
    disable: [(d: Date) => !canCheckIn(blocked, toLocalDateStr(d))],
    defaultDate: state.checkin || undefined,
    onChange: (_d, str) => {
      state.checkin = str;
      if (state.checkout && !canCheckOut(blocked, str, state.checkout)) { state.checkout = ''; checkout.clear(); }
      checkout.set('minDate', str ? addDays(str, 1) : today); // also redraws the days on offer
      render();
    },
  });
  // Labels point at the visible alt inputs.
  checkin.altInput?.setAttribute('id', 'bk-checkin-display');
  checkout.altInput?.setAttribute('id', 'bk-checkout-display');
  document.querySelector('label[for="bk-checkin"]')?.setAttribute('for', 'bk-checkin-display');
  document.querySelector('label[for="bk-checkout"]')?.setAttribute('for', 'bk-checkout-display');
  pickers = [checkin, checkout];
  render();
}

let started = false;
export function initBooking() {
  if (started) return;
  started = true;
  document.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-book]');
    if (!t) return;
    e.preventDefault();
    openBooking(t);
  });
  document.addEventListener('keydown', onKey);
  // Warm up on intent: a hover or focus on any Book trigger starts the downloads.
  const warm = (e: Event) => {
    if (!(e.target as HTMLElement).closest?.('[data-book]')) return;
    void loadPicker();
    void loadAvailability();
  };
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('focusin', warm);
}
