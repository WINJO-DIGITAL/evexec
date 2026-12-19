# Chat Booking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the homepage 3-step booking form with a chat-style booking that sends the same `/api/booking/create` request.

**Architecture:** Pure logic (state, flow, dates, price, payload, validation) in plain TypeScript modules tested with `node --test` after an esbuild compile; UI in React TSX components bundled by esbuild with `preact/compat` aliased for `react`, into `public/js/chat-booking.js` (committed). `index.html` keeps the `#quote` section as the mount point.

**Tech Stack:** TypeScript, React API (Preact 10 runtime), esbuild, node:test, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-19-chat-booking-design.md`

## Global Constraints

- Dates DD/MM/YYYY, times 24-hour HH:MM, UK time (`Europe/London`); plain `YYYY-MM-DD` values rearranged without `Date` parsing.
- Request body identical in shape to the current wizard's (`index.html` `bwSubmit`), including `terms_accepted: true` only after the box is ticked and `company_website` honeypot.
- No WhatsApp promise; booking is a request until the office accepts it.
- Passengers 1–4 per booking (5+ → quote); luggage 0–8; max 5 extra stops.
- No new paid services. Google Places key from `/api/config` as today.

## Review Focus

- Customer edits the direction after picking an address/flight: flight number must be dropped/asked again, address question re-worded → test `rewind keeps compatible answers` (Task 1).
- Today + a time already passed, or return before outbound → refused with a message → tests in Task 1 `validateWhen`.
- Customer near midnight / BST change: "Today" must be the UK date, not UTC → test `ukToday uses Europe/London` (Task 1).
- "Other UK airport" selected → payload sends price-less booking, summary says price confirmed later → test `price null for other airport` (Task 1).
- Server returns an error (400/429/500) → message shown in chat, Request button usable again → Playwright route-mock test (Task 3).

---

### Task 1: Pure booking logic

**Files:**
- Create: `src/chat-booking/config.ts`, `src/chat-booking/dates.ts`, `src/chat-booking/logic.ts`
- Create: `scripts/build-chat.mjs`, Modify `package.json` (`build:chat`, add `tests/unit/chat-booking.test.cjs` to `test:unit`, devDeps `esbuild`, `preact`)
- Test: `tests/unit/chat-booking.test.cjs` (requires a CJS build of `logic.ts` written to `tests/.build/chat-logic.cjs` by `build-chat.mjs --test`)

**Interfaces (Produces):**
- `type Answers = { intent?: 'yes'|'no'; direction?: 'to'|'from'; trip?: 'oneway'|'return'; airport?: string; address?: string; flight?: string; passengers?: number; bags?: number; date?: string; time?: string; retDate?: string; retTime?: string; retFlight?: string; stops?: string[]; name?: string; phone?: string; email?: string }`
- `type StepId = 'intent'|'direction'|'trip'|'airport'|'address'|'flight'|'passengers'|'bags'|'when'|'retWhen'|'retFlight'|'stops'|'contact'|'summary'`
- `stepsFor(a: Answers): StepId[]` — active steps in order (flight only if from; retWhen if return; retFlight if return && to).
- `nextStep(a: Answers): StepId | null` — first active step without an answer.
- `rewindTo(a: Answers, step: StepId): Answers` — clears that step's answer and any later answer that no longer applies (flight cleared when direction changes; retWhen cleared when date changes to after it).
- `priceFor(a, airports: Airport[], extraStop: number): number | null`; `type Airport = { name: string; oneWay: number|null; ret: number|null }`
- `buildPayload(a, honeypot: string): Record<string, unknown>` — same fields as `bwSubmit`.
- `validatePhone(s): string|null`, `validateEmail(s): string|null` (null = ok, else message).
- dates.ts: `ukToday(now?: Date): string` (YYYY-MM-DD), `addDays(iso, n): string`, `fmtDate(iso): string` (DD/MM/YYYY), `fmtWhen(iso, hhmm): string` ("Fri 26/12/2026 at 14:30"), `ukNowPlus(mins, now?): {date, time}` rounded up to 5 min, `validateWhen(date, time, now?, after?: {date,time}): string|null`.

- [ ] Step 1: write tests: stepsFor variants; nextStep; `rewind keeps compatible answers`; priceFor (Manchester oneway 90, return 170, +2 stops ×5, other airport → null); buildPayload for from+return matches the old wizard mapping (pickup_location=airport, dropoff_address=address, return_pickup=address, return_destination=airport, luggage "2 pieces"); `ukToday uses Europe/London` (2026-03-29T23:30Z → 2026-03-30); fmtWhen; validateWhen (past time today refused, return before outbound refused, past date refused).
- [ ] Step 2: run `npm run test:unit` → fails (module missing).
- [ ] Step 3: implement modules + `build-chat.mjs` (esbuild: `src/chat-booking/main.tsx` → `public/js/chat-booking.js` iife minified, alias react/react-dom → preact/compat; `--test` also builds `logic.ts`+`dates.ts` to CJS).
- [ ] Step 4: tests pass. Step 5: commit.

### Task 2: Chat UI components and styles

**Files:** Create `src/chat-booking/main.tsx` (mount + config/session/rebook/preselect loading), `ChatBooking.tsx` (state, transcript, rewind), `steps.tsx` (one input component per StepId), `DatePicker.tsx` (calendar + hour/minute buttons), `AddressInput.tsx` (Places PlaceAutocompleteElement, typed text accepted, saved-address chips), `public/css/chat-booking.css`.

**Interfaces:** Consumes Task 1. Mount: `document.getElementById('chatBooking')`. Submit through `fetch('/api/booking/create')` with Bearer token from `window._evexecSession` / `window._evexecSb` when present.

- [ ] Step 1: build `npm run build:chat`; bundle < 30 KB gzip.
- [ ] Step 2: Commit.

### Task 3: Swap into the homepage and test end to end

**Files:** Modify `index.html` (replace `#quote` inner markup with `<div id="chatBooking">` + noscript fallback; remove `bw*` CSS/JS and `bwInitRebook`; add css/js tags); Modify `tests/e2e/02-booking-wizard-ui.spec.ts` (chat flow: step order, edit-rewind, 5+ passengers, terms required, submit success with API mocked, server error shown).

- [ ] Step 1: update Playwright spec; Step 2: run against local static server with `/api/*` mocked → pass; Step 3: screenshots at 390×844 and 1366×900, check no console errors; Step 4: commit, push branch, check Vercel preview.
