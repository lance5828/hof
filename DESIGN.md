# Home of France: rebuild plan (DRAFT, not started)

Status: built on branch `astro-rebuild` (not committed or deployed yet). See section 18.

Baseline: `/jury` on 2026-12-21 scored the live site 6.0 (critic), about 7.1 as a jury estimate.
The full card is in `.jury/hofstaycation.com/scorecard.md`. Target: 8 or more in every critic
category, with the booking flow working exactly as it does today.

## 0. Brief

- **Subject:** Home of France, one studio suite on the Tagaytay ridge facing Taal Lake and the volcano. "France" is a person's name.
- **Audience:** couples and small groups (1 to 4 guests) from Metro Manila who want a short cool-weather getaway. They mostly arrive from Facebook or Instagram, on phones.
- **Job:** get a booking. That means checking dates, seeing the price, then GCash deposit, then Formspree and a Telegram notification to the host.
- **Assets:** 7 current photos (`images/`), real prices, real reviews, the logo system zip.
- **Language:** English, with Tagalog reviews kept as written.
- **Confirmed facts:**
  - The suite is on the 21st floor (from the owner).
  - No elevation figure is used, because none was given and none will be invented.
- **Assumption:** new photos come later (shot list in section 6).

## 1. Concept card: Altitude

```
Idea:        The site is the trip up the ridge: you start inside the clouds and the page climbs until Taal opens up below you.
Metaphor:    altitude and weather on the Tagaytay ridge (fog line, cloud break, lake below)
Signature:   cloud break on the hero. A mist layer over the real Taal photo parts as you scroll, and the headline rides above it.
             (OGL fog shader over the <img>; CSS mask fallback; the static photo under reduced motion)
Emotion:     cool air, quiet, "we made it up here"
Motion verb: rise and clear: things lift slowly and come into focus like fog burning off
Screenshot:  the frame where the clouds have just split and the volcano sits under the headline
```

**Anchor (why it cannot be moved):** the suite looks down on Taal from the ridge, and the fog
line is a real daily event in Tagaytay. Swap test: a Baguio rental could borrow "clouds" but not
the lake-and-crater reveal under them. Portability is about 2 of 5. The real floor (21) pins it
further: the altimeter rail counts up to "21F" at the view band.

**Decisions the concept forces:**

1. **Layout:** the page is a vertical section through the air, cut into altitude bands. Clouds and arrival come first, then the suite, the view, the amenities, the ground (location), and the reviews. An altimeter rail on the right edge names the current band. It doubles as section navigation, which also solves the missing phone menu.
2. **Motion:** "rise and clear". Reveals go from blur and low opacity to sharp while lifting a few px. There are no slide-ins from the sides. Reveals fire early (rootMargin +20%), which fixes the blank Location band.
3. **Palette:** sampled from the hero photo, so fog white, Taal blue-grey, ridge green-black and dusk gold. The maroon stays as the one accent for Book only.
4. **Type:** a variable-width family. Headlines are set expanded, wide like a horizon, and body text at normal width. Proposed: Archivo (Google, width 62 to 125), one family with two voices.
5. **Survives past the hero:**
   - The footer is "ground level": address, directions, how to get here.
   - The 404 is "lost in the fog": the page is fully clouded, with one way back down.
   - The booking modal title reads as your stay's altitude band.

**Name:** France is a real person and stays private (owner's decision). The name appears only
in the wordmark, set properly in the display face. There is no host note.

## 2. Stack and where the work happens

- **Stack:** Astro, static output. The site is content plus one booking flow, and Astro ships the least JS and handles page-to-page transitions. GSAP and Lenis handle motion. OGL is used only for the hero fog.
- **Work location:** clone the repo outside iCloud, for example `C:\dev\hof`. iCloud Drive is already refusing reads of `index.html` and `CNAME`, and `node_modules` and `dist` would make it worse. Use a new branch `astro-rebuild` off `main`. `main` already has the promo-pricing work; `promo-pricing` only adds junk files on top.
- **Pages:**
  - `/` (home)
  - `/suite`: full gallery, house rules, what's included (owner's choice)
  - a designed 404
  - Booking stays a modal, reachable from every page.

## 3. Deploy and calendar sync (the hard constraint)

Today Pages serves the repo root as-is, and the sync workflow commits `data/synced-blocks.json`
every 30 minutes. An Astro build changes three things:

1. **Pages source:** this has to switch from "Deploy from a branch" to "GitHub Actions" (a repo setting the owner flips at cutover). The deploy workflow uses `withastro/action`.
2. **Data path:** the JSON moves to `public/data/` so it lands in `dist/data/`. Update the output path in `sync-calendar.js` to match. The site keeps fetching `data/*.json` at runtime.
3. **Republish on every sync:** a push made with the default `GITHUB_TOKEN` does not trigger other workflows, so a plain `on: push` deploy would let availability go stale. Fix: the deploy workflow also runs on `workflow_run` of "Sync booking calendar" (completed, success). That event fires because the sync itself starts from `schedule`.

Also:
- `CNAME` moves to `public/CNAME`.
- Set `site: 'https://hofstaycation.com'` in `astro.config.mjs`.
- Use `@astrojs/sitemap` and add `public/robots.txt`.
- **Cutover:** build and score locally first, then merge, flip the Pages source, and verify the live booking flow.
- **Rollback:** flip the Pages source back to the branch on the last static commit.

## 4. Carry-over inventory (each line gets "moved + verified")

| Item | Today | In the rebuild |
|---|---|---|
| Availability | `fetch('data/manual-blocks.json')` + `synced-blocks.json` → flatpickr disabled ranges | same fetch paths from `public/data/`; flatpickr via npm |
| Pricing | `calc()`: weekday/weekend rate, extra guest per night (max 4), towels, parking, deposit/balance | port as a TS module, same numbers; unit-test it against the current outputs |
| Promo codes | POST `{code}` to the Worker `/promo`, returns `{valid, code, percent}`; percent off the total | same endpoint, same messages; no codes in the client |
| PH holidays | 2026 list (Proclamation 1006), `isPHHoliday()`; currently unused | keep; add 2027 when proclaimed |
| Steps and payment | 3-step modal, GCash tab (card "coming soon"), reference number | same flow, rebuilt accessibly (real buttons, focus trap, Esc to close) |
| Submit | Formspree `xykqnwpl` + Telegram worker `hof-notify.hofstaycation.workers.dev` | unchanged endpoints; `worker/` stays as-is |
| Analytics | GA4 `G-8457QG87C4`; Meta Pixel; events begin_checkout, add_booking_info, add_payment_info, generate_lead / InitiateCheckout, AddBookingInfo, AddPaymentInfo, Lead | same IDs and event names; pixel `<img>` inside `<noscript>` with `alt=""` |
| Map | OpenStreetMap iframe + Google Maps directions link | keep, with a focus style; lazy-load it |
| Social | facebook.com/homeoffrance | keep |
| Domain | `CNAME` | `public/CNAME` |

Submit-step test: one real test booking on the rebuilt site (owner's choice). It sends a real
Formspree email and a real Telegram message. Ask the owner right before sending it, then check
that both arrive with the same fields as today.

## 5. Jury fixes the rebuild must close (from the scorecard)

- **Hover and focus:**
  - Nav links get an underline draw.
  - Book buttons get a fill wipe.
  - Focus is a 2 px maroon ring with a 3 px offset, and every focus stop must be visible.
- **Reveals and speed:**
  - Reveals fire early, with no blank bands.
  - The hero settles under 2.6 s (today 9.2 s on mobile).
- **Contrast:** gold appears on dark bands only, and the eyebrow labels are removed (sections 8 and 16).
- **Phone navigation:** the altimeter rail, plus a menu button. Tap targets of at least 44 px.
- **Nav over dark sections:** the nav color follows the band through one variable on `<html>`.
- **404:** a designed page ("lost in the fog").
- **Meta and markup:**
  - Add og:*, twitter:card, a favicon, a canonical link, `LodgingBusiness` JSON-LD, `<main>`, a skip link, and width/height on every image.
  - Remove the clickable `<div>`.
- **Copy:**
  - Match it to the photos: no "crisp white linen", and "city lights" only with a night photo.
  - Crop the McDonald's ad off the TV.
  - Rewrite the 16 em dashes.

## 6. Photos (later swap)

Use the current photos now, with the copy rewritten to match them. The owner will try to shoot:
1. The hero view as an original of at least 2400 px wide. Today's file is 1200×800 and looks soft on large screens.
2. The Taal view at dusk and at night (city lights).
3. The bed with the linen guests actually get.
4. The living area with the TV off or showing the PS4 menu.
5. Morning fog at the window, which is perfect for the concept.
6. Two or three details: kitchenette, view from the bed, entrance.

## 7. Acceptance criteria

- Booking works end to end with the same prices, promos, deposits and notifications (section 4 all checked).
- Mobile LCP at most 1.5 s (today 1.24 s), CLS under 0.05, and the hero settled under 2.6 s.
- Book is visible at all times. Reduced motion gives a complete, calm page with the static photo.
- Zero audit FAIL, zero serious axe violations, no overflow, and zero console errors.
- A fresh `/jury` critic scores 8 or more in every category.

## 8. Palette

Sampled from the current photos (hero band averages: sky #dbe3e8, cloud #d0d8dd, lake #9bb0c7,
ridge #292624; suite photos: maroon #4a1722 and warm gold #d9b885). It is one committed theme.
Light and dark bands alternate like air and ground, and they never switch to a dark mode.

| Role | Name | Hex | Use | Contrast (checked) |
|---|---|---|---|---|
| ground (light) | fog | `#E9EDEF` | light bands | ink 13.8, slate 6.3 |
| surface | cloud | `#F6F7F8` | modal, form fields, `/suite` sheets | slate 6.9 |
| ground (dark) | ridge | `#1C1E20` | dark bands (view, ground, footer) | fog 14.2, lake 7.0, dusk 8.9 |
| ink | ink | `#22201F` | text on light | 13.8 on fog |
| muted | slate / lake | `#4F5661` on light, `#9AA9BD` on dark | secondary text | AA in both |
| line | | ink at 14%, or fog at 16% on dark | hairlines, the altimeter rail ticks | non-text only |
| accent | maroon | `#5E1622` | Book only, and the focus ring on light | white on it 13.0 |
| accent (dark) | dusk | `#D9B885` | Book and the focus ring on dark bands, the "21F" marker | 8.9 on ridge, ink on it 8.6 |

Rules:
- Maroon on ridge is only 1.28:1. So on dark bands Book turns into a dusk fill with ink text, and the focus ring turns dusk.
- Gold text never sits on light. This removes all 10 contrast failures.
- The "Tagaytay" gradient word is dropped. One accented word as the only typographic idea is an AI tell (art-direction.md, number 8).
- Selection color: maroon with white text. The scrollbar is left native.

## 9. Type

**Archivo** (Google, variable: width 62 to 125, weight 100 to 900), self-hosted with
`font.mjs google "Archivo" 100..900`. It is one family with two voices: **expanded** for
anything that reads like a horizon (headlines, the wordmark, the rail), and **normal** for
reading. Check that the font has the ₱ glyph (U+20B1). If it doesn't, set prices with a
fallback face for that glyph only.

| Token | Size (fluid) | Width / weight | Tracking / leading | Use |
|---|---|---|---|---|
| `t-hero` | `clamp(3.25rem, 9.5vw, 10rem)` | 125 / 800 | -0.035em / 0.92 | hero line only |
| `t-xl` | `clamp(2.5rem, 6vw, 6rem)` | 125 / 750 | -0.03em / 0.95 | band headlines |
| `t-l` | `clamp(1.75rem, 3.2vw, 3rem)` | 112 / 600 | -0.02em / 1.1 | review statement, `/suite` titles |
| `t-m` | `clamp(1.25rem, 1.6vw, 1.5rem)` | 100 / 600 | -0.01em / 1.25 | amenity names, prices |
| `t-body` | `1.0625rem` (17 px) | 100 / 400 | 0 / 1.55 | text |
| `t-small` | `0.8125rem` (13 px) | 112 / 600 | +0.02em / 1.3 | rail labels, captions, meta; tabular figures |

Details:
- Hang punctuation on the hero line.
- `text-wrap: balance` on headlines and the hero subtitle, which fixes "₱2,200/night" wrapping alone.
- Use non-breaking spaces in "21 F", "2 PM" and "₱2,200".
- Use tabular figures for prices and times.
- Use real apostrophes.
- No em dashes anywhere.

**Kinetic type (one use only):** the hero line's width axis goes from 112 to 125 as the clouds
clear, so the line widens like the horizon opening. It is driven by the same variable as the fog.

## 10. Grid, rhythm, shape

- **Grid:**
  - Desktop: 12 columns, gutter `clamp(16px, 2vw, 32px)`, outer margin equal to the gutter.
  - Text hangs from three lines only: column 1, column 5 and column 9.
  - The altimeter rail lives in the right margin, fixed and 56 px wide, outside the grid.
- **Phone:**
  - 4 columns, 20 px margins.
  - The rail collapses into the top bar as the current band name, next to Menu.
- **Rhythm:** four moods.
  - tight: 64 px
  - normal: 128 px
  - airy: 224 px
  - full: `100svh`
  
  Assigned per band in section 11. No two neighbouring bands use the same mood.
- **Shape:**
  - One rule: 4 px radius on controls (buttons, fields, the modal).
  - 0 on images and bands, because a horizon is a straight line.
  - No cards with shadows. Every icon card grid becomes an index list.

## 11. Composition: one layout family per band

The rail shows these band names, in this order: **Cloud line · The suite · 21F · On site · Ground · Guests**.

**Home**

```
1. CLOUD LINE            full-bleed media (family 9), sticky stage, mood: full
┌──────────────────────────────────────────────────────────┬──┐
│ Home of France                                     [Book] │▕ │ rail
│                                                           │▕ │
│        ABOVE IT ALL,                     (fog layer)      │▕◂│ Cloud line
│        IN TAGAYTAY                                        │▕ │
│        Studio suite · 21st floor · from ₱2,200 a night    │▕ │
│        [Book your stay]   See the suite                   │▕ │
│   ~~~~~~~~~ clouds part here onto the lake line ~~~~~~~~  │▕ │
│                                           [pause fog ‖]   │  │
└──────────────────────────────────────────────────────────┴──┘
  190svh (150svh on phone): 90svh of scroll belongs to the cloud break.

2. THE SUITE             asymmetric pair (family 3), mood: normal, fog ground
┌─────────────────────────────────────┬──────────────────────┐
│ [room-title photo, cols 1-7]        │ col 9-12:            │
│                                     │ A studio for two,    │
│                                     │ room for four.       │
│                                     │ 1 to 2 guests · max 4│
│                                     │ Check-in 2 PM        │
│                                     │ 22-hour stay         │
│                                     │ See the suite  →     │
└─────────────────────────────────────┴──────────────────────┘

3. 21F                   poster (family 1), mood: airy, ridge ground
┌────────────────────────────────────────────────────────────┐
│ 21 FLOORS UP.                                  (t-xl, wide)│
│ [featured-package-view, full width, 0 radius]              │
│ col 5-8: the town below and the weather, from the balcony. │
└────────────────────────────────────────────────────────────┘

4. ON SITE               index list (family 2), mood: tight, fog ground
┌────────────────────────────────────────────────────────────┐
│ Wi-Fi            │ Fast enough to work or stream.     │ ◦  │
│ Netflix + PS4    │ A big screen for slow nights.      │ ◦  │
│ Kitchenette      │ Cook in, in your own space.        │ ◦  │
│ 24/7 security    │ Gated grounds, guarded round the…  │ ◦  │
│ Billiards, badminton │ …                              │ ◦  │
│ Parking          │ ₱500 a night · clubhouse option    │ ◦  │
└────────────────────────────────────────────────────────────┘
  This replaces the icon card grid. Rows hang from columns 1, 5 and 12.

5. GROUND                sticky narrative (family 6), mood: normal, ridge ground
┌──────────────────────────┬─────────────────────────────────┐
│ [map, sticky, cols 1-6]  │ How to get here                 │
│                          │ Address (real)                  │
│                          │ Nearby drive times (site.ts)    │
│                          │ Parking: building / clubhouse   │
│                          │ Get directions                  │
└──────────────────────────┴─────────────────────────────────┘
  Phone: the map comes first, then the steps. The map lazy-loads with a focus ring.

6. GUESTS                statement (family 7), mood: airy, fog ground
┌────────────────────────────────────────────────────────────┐
│ "One review set large, cols 1-10, t-l."                    │
│  — Name, via Facebook                                      │
│ two shorter reviews in a quiet row, the Tagalog one as is  │
└────────────────────────────────────────────────────────────┘

7. FOOTER FINALE         footer as finale (family 10), ridge ground
┌────────────────────────────────────────────────────────────┐
│ COME UP.                                  (t-hero, wide)   │
│ [Book your stay]  from ₱2,200 a night                      │
│ address · Facebook · parking · © Home of France            │
└────────────────────────────────────────────────────────────┘
```

**`/suite`**: a gallery wall (family 4).
- The hero is room-title, arriving through the fog curtain transition.
- Next comes a gallery wall of all the room photos, hung on the grid with deliberate empty cells.
- Then three plain sections, set as definition lists, not cards:
  - what's included
  - house rules
  - prices: weekday and weekend, extra guest per night, deposit, parking

**`404`**: the fog is pinned at full density. The page reads "Lost in the clouds. This page
isn't up here." with the links "Back down to the suite" and Book.

**Phone (390 px)**, composed rather than shrunk:
- **Top bar:** the wordmark, the current band name, Menu and Book (44 px targets).
- **Menu:** a full-screen fog overlay with the six bands as large links. Focus stays trapped inside it, Escape closes it, and the button carries `aria-expanded`.
- **Hero:** the hero line sets at 52 px minimum, and the cloud break gets 150svh.
- **Suite and Ground bands:** these stack as image then text.

## 12. Motion language

- **Verb:** rise and clear.
- **Ease:** `CustomEase.create('rise', 'M0,0 C0.2,0.6 0.3,1 1,1')`, a slow settle used for everything. Page transitions use `expo.inOut`.
- **Durations:**
  - hover: 0.35 s
  - text reveal: 1.1 s, stagger 0.06 s
  - image reveal: 1.4 s
  - page transition: 0.9 s each way
- **Reveal:** move up 16 px, opacity from 0 to 1, and on desktop only a blur from 6 px to 0. Phones skip the blur to save the frame budget. The trigger fires early, at `top 85%` plus a `rootMargin` of +20%, so no band is ever caught blank.
- **Hero intro:** the line and buttons rise in, and everything is settled by **1.6 s**. The LCP `<img>` is visible from the first paint; the fog fades in over it.
- **Page transition (fog curtain):** mist rolls up from the bottom and covers the page, the new page loads under it, then the mist clears upward. It uses Astro's page-swap lifecycle and runs in parallel with the fetch.
- **Idle:** the fog drifts on `uTime` while the hero or the 404 is on screen. The rest of the page is still at rest, which is a deliberate decision for a quiet brief; the hovers carry the life. The fog has a visible pause toggle (WCAG 2.2.2).
- **Reduced motion:** no smooth scroll, no GL and no blur. Content is visible at once. The hero shows the static cloud-break composition described in section 14.

## 13. Interaction: three treatments, one per role

| Role | Treatment | Touch / reduced motion |
|---|---|---|
| Book, Book your stay (primary) | **fill rises from the bottom** like fog lifting: ridge (on light) or ink (on dusk) floods up behind the label in 0.35 s, and the label stays AA | `:active` fill; under reduced motion the fill shows with no movement |
| Nav, rail, Menu links | **underline draw** plus the rail marker sliding to the hovered band; the current band keeps its line | current band marked |
| Images (suite, `/suite` gallery) | **clears into focus**: scale 1.04 inside a clipped frame and a slight brightness lift, 0.6 s | none; the scroll reveal does the work |
| Inline and utility links | underline at rest that thickens | same |

Focus everywhere: a 2 px ring with a 3 px offset, maroon on light and dusk on dark. The map
iframe, "Get directions" and every Book button get it. A "Skip to content" link is the first
focus stop.

## 14. Signature: the cloud break (spec)

- **Structure:**
  - The hero stage is `position: sticky`, 100svh, inside a 190svh section (150svh on phone).
  - The layers, bottom to top:
    - the `<img>`: the LCP element, `fetchpriority="high"`, AVIF and WebP via Astro `<Image>`
    - the fog `<canvas>`
    - a DOM scrim behind the text
    - the text
- **Canvas:**
  - It is OGL and lives only in the hero stage and on the 404, not as a full-page layer.
  - It renders at half resolution (fog is soft) with DPR capped at 1.5, and pauses off screen and when the tab is hidden.
- **Uniforms:**
  - `uProgress` (0 to 1, scroll through the hero)
  - `uTime` (idle drift)
  - `uMouse` (wind, ±8% horizontal push; scroll velocity on touch)
  - `uDensity` (1.0 on the 404)
  - `uFog` `#E9EDEF`
  - `uShade` `#B9C4CF`
- **Fragment shader:**
  - Two layers of domain-warped fbm (4 octaves) drift at different speeds for depth.
  - Alpha is `smoothstep` of the noise minus `uProgress * 1.2`, shaped by a horizontal break centred on the lake line (about 55% down). The clouds open sideways from the water outward, not as a plain fade.
  - Wisps stay at the top at `uProgress = 1`.
- **First frame (`uProgress = 0`):**
  - Not a white-out: clouds cover about 60%, with a gap that already shows the volcano under the headline.
  - The best frame comes first.
- **Driver (`src/motion/altitude.ts`, one variable):** scroll progress through the page feeds:
  - the fog `uProgress` (hero range)
  - the hero line width axis (112 to 125)
  - the rail label and marker (band index)
  - `html[data-tone]` (light/dark), which switches nav ink, Book style and focus colour together
- **Without GL** (reduced motion, no WebGL, Save-Data):
  - The `<img>` sits under two static blurred fog gradients (CSS, top wisps plus side banks), framing the open break.
  - It must look designed, not broken.
- **Budget:**
  - The hero must hold 55+ fps on the throttled phone.
  - If it drops, cut to 3 octaves, then one layer.

## 15. Performance budget

- JS at most 120 KB gzipped in total: GSAP core plus ScrollTrigger and CustomEase, Lenis (desktop only), OGL, flatpickr and the app.
- GA4 and the Meta Pixel load `async` after first paint, with the same events.
- Photos go through Astro `<Image>` at widths 640, 1280 and 1920 in AVIF and WebP, with width and height set on every one.
- **Hero source is only 1200×800.** It will look soft on large and retina screens. The fog hides some of that, but a 2400 px or larger original is the top item on the shot list.

## 16. Genericness test

What a generic model would produce for "luxury staycation site with clouds":
- a parallax mountain hero
- a glass nav
- an icon card grid
- a gradient accent word
- cream serif

What changed, and why:
1. Icon card grid → index list rows (On site).
2. Glass or blurred nav → the ink switches by band tone through one variable.
3. Gradient "Tagaytay" → removed. The type is the idea (the hero line widens as the clouds clear).
4. Gold eyebrow above every heading → removed. The rail names the band, which also fixes the contrast failures.
5. Generic particle clouds → domain-warped fog that opens a real break onto the real lake photo, along the real lake line.
6. System font → Archivo's width axis, used as "horizon width".
7. The real floor number (21F) is the climax of the rail, so the page couldn't belong to a different building.

## 17. Build order (when approved)

1. Clone to `C:\dev\hof` and create the `astro-rebuild` branch.
2. Scaffold Astro and move `public/` (images, `data/`, `CNAME`).
3. Port the booking logic (section 4) and write unit tests on `calc()` against today's numbers. Nothing visual happens until these pass.
4. Static pages with motion off: home, `/suite`, 404. Tokens and type.
5. Motion: reveals, hovers, rail, page transition.
6. The cloud break shader, then its no-GL fallback.
7. Deploy workflow plus the `workflow_run` hook on the sync. Test with a manual sync run on a fork or with a dry run.
8. QA loop (at least two passes with fresh critics), then the real test booking with the owner's OK, then cutover.

## 18. Build notes (decisions made while building)

- Honesty: the hero photo is a Tagaytay ridge view of Taal, not taken from the suite, and the
  balcony photo shows the town and sky. Copy never claims Taal is visible from the suite.
- First-screen text ([data-intro]) animates with CSS keyframes, not GSAP, so the LCP element
  never waits for the motion bundle. Phone LCP went from 7.5 s to 2.3 s.
- GA4 and the Meta Pixel queue calls through inline stubs and download after `load`, and only
  on hofstaycation.com, so local and preview builds never reach the real numbers.
- flatpickr loads on first intent to book (hover/focus on a Book trigger, or opening).
- /suite opens on its own cloud break, over the real balcony view, and its floor readout rides
  from 21F to G between "House rules" and the footer. The lift bands are marked in the markup
  with `data-lift="start"` and `"end"` (no end means the footer).
- Deploy: `deploy.yml` (push to main, manual, or called by `sync-calendar.yml` only when the
  calendar changed). Calendar output moved to `public/data/synced-blocks.json`.
- Rail: white with mix-blend-mode difference on light/dark bands, a frosted strip over the hero
  photo, and a lift-car marker that rides the shaft with page progress. Page changes pass
  through a fog curtain that shows the destination floor ("21F · The suite").
- Blind critic scores (screenshots only): pass 1 7.05 and 7.10, pass 2 7.0, pass 3 7.1. The
  cap is the interior photography: ungraded phone shots and repeats. New photos are the next
  lever (see the shot list in section 7).
- Jury fixes after launch (critic 7.0): the suite pair is its own box so the sticky text stops
  before the details row; the floor readout (rail and phone header) counts 21F to G between
  "On site" and "Ground"; the rail band "21F" is now "The view" so it
  doesn't repeat the readout.
- Room photos come from `src/assets/graded`, baked by `scripts/grade-photos.py` (white balance,
  saturation, straightening, crop; no retouching). Each page shows the bed once.
- The home headline's glyphs are inlined (`scripts/hero-font.py`, 2.4 KB). Re-run it if the
  headline changes. CSS ships inside the HTML.
- Second jury round (critic 7.4): the TV menu crop is gone, home uses `room-title.jpg` for the
  bed and /suite the wide room, cropped above the towels. Amenities are grouped
  by lift stop (21F, Below); times and nightly rates are set at display size.
- The map is a static OpenStreetMap picture (`src/assets/map-osm.png`, toned by
  `grade-photos.py`) linking to Google Maps. Keep the "OpenStreetMap contributors" credit.
- Section links are handled in the capture phase, before Astro's router, or the router jumps
  and Lenis animates from a stale position. Links to a section of another page scroll there in
  `resetScroll`.
