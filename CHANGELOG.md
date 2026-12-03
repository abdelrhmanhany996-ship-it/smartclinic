# SmartClinic — Changelog

Live: https://smartclinic-abdelrhman-se.vercel.app · Repo: abdelrhmanhany996-ship-it/smartclinic

## 1. First release
- **Stack:** Next.js 15, TypeScript, Tailwind 4, PostgreSQL, signed-cookie auth (bcrypt + JWT), Web Push, PWA, Electron shell.
- **Roles:** Super Admin, Receptionist, Doctor — role guards on every API route; disabled users / suspended clinics lose access immediately.
- **Multi-clinic:** every query is scoped by the session's clinic; cross-clinic IDs return 404 (verified by tests).
- **Reception:** Overview, Calendar, New Appointment (slots → patient → confirm), Live Queue, Patients, Notifications, Reports, Settings; actions Check-in / Start / End / Skip / Recall / Reschedule / Cancel / No-show.
- **Booking confirmation:** queue number + private link, Send WhatsApp / Send Telegram / Copy link with a pre-written message.
- **Patient app** `/t/<token>` (no login): booked time vs estimated time, patients ahead, now serving, delay banner, "turn approaching" (clinic-configurable threshold), "your turn", completed; notifications centre; clinic address / call / directions; never shows other patients' data.
- **Queue engine** (`lib/queue.ts`): one queue per doctor per day, delays propagate, learns from today's real consultation times.
- **Doctor dashboard:** today's list, current / next patient, start / end, working hours and average duration, statistics.
- **Super Admin:** clinics, accounts, subscriptions, platform stats.
- **UI:** light / dark, Arabic RTL / English LTR, responsive; design tokens from the reference.
- **PWA:** manifest, service worker, offline page, icons, install prompt (Android) and instructions (iOS).
- **Docs / tooling:** README, `docs/DEPLOYMENT.md`, migrations, seed with fictional data, end-to-end test (`npm run test:e2e`).

## 2. Deployment
- Code pushed to GitHub; Vercel project linked (auto-deploy on push to `main`).
- Supabase (PostgreSQL) connected; migrations and first Super Admin are created during the build.
- `apphosting.yaml` added for Firebase App Hosting (Firebase project `smartclinic-eg-2026` created; not deployed — needs Blaze billing + GitHub link from the console).
- Vercel deployment protection removed so patients can open links; `APP_URL` set to the real domain.
- Demo data enabled (`SEED_DEMO=1`); the public demo Super Admin is never created in production.

## 3. PWA improvements
- Per-appointment manifest for patients (opens straight on their own queue, clinic name/colour).
- Staff "Add to Home Screen" button in the sidebar; manifest shortcuts.

## 4. Medical records & prescriptions
- Migration `002`: patient profile (birth date, gender, allergies, chronic conditions, blood type) and `prescriptions`.
- Doctor: **Patients** page with search; patient file (medical profile, allergy alert, visit history, prescription history).
- **Prescription:** diagnosis, medicines (name, dose, frequency, duration, instructions), advice, follow-up date; **voice dictation** (Web Speech API, Arabic / English).
- **Save & send + print** (A5 print layout) and **Save & send** — sends to the patient's app with an in-app notification and push.
- Patient app tab **My record**: all prescriptions, upcoming appointments and follow-ups, previous visits, own medical details, print.
- Medical data is doctor-only (reception sees demographics and visits); audit log entries for views, creates and sends.

## 5. Add patient
- **Add patient** button for reception and doctor; saving also books the visit and opens WhatsApp / Telegram with the message containing the patient's app link (copy link if "link only").
- Visit section: exam date, optional time (first free slot if empty), visit type chips (visit, follow-up, X-ray, lab test) and a details box.
- Migration `003`: `appointments.reason`. New visit types: X-ray, Lab test.
- "Save changes" renamed **Save** everywhere.
- Add and Edit use one shared patient-data form (name, phone, birth date, gender, contact method, blood type, allergies, chronic conditions, notes).

## 6. Doctor actions
- Next to each patient: **Postpone** (type the new date and time, or pick a free slot) and **Cancel booking**.
- Doctors may book into their own queue only, and cancel / postpone / no-show their own patients.
- Typed times accepted on any minute; clear message with the working hours when outside them; day-off / holiday messages.

## 7. Clinic schedule (Settings → Working days & hours)
- Open / closed per weekday with from–to hours; intersects with each doctor's own hours.
- **Holidays:** dated closures with an optional reason; booking and postponing are blocked (existing appointments are not auto-cancelled).
- Closed days shown in the calendar.

## 8. Send after save
- After saving patient edits or postponing, a dialog offers **WhatsApp / Telegram / Copy link** (or "Not now").
- **WhatsApp button** on the patient file (opens the chat; carries the app link when there is an active booking) and in the reception patient dialog.
- Emoji removed from WhatsApp / Telegram messages (WhatsApp's redirect corrupts them).

## 9. Fixes
- Supabase `EMAXCONNSESSION` (pool of 15): 2 connections per serverless instance, transaction pooler URL (`DATABASE_POOL_URL`, port 6543), no per-instance LISTEN; realtime falls back to 5-second polling on Vercel; function region moved to Dublin.
- "Already exists" when saving a patient: phones compared in normalised form, clash names the other patient; migration `004` stores all phones in international format; seed normalised.
- Error screen with auto-reload for stale tabs after a deploy.
- Login rate limit counts failed attempts only.
- Reports query alias bug; audit-log metadata bug; manifest duplicated on patient pages.

## 10. Tests
`npm run db:reset && npm run build && npm start`, then `npm run test:e2e` — 93 checks: booking → link → patient view → start → live update → delay → notifications → completion; permissions; clinic isolation; prescriptions; schedule and holidays.

## Security notes
- Rotate the Supabase database password and your Super Admin password (both were shared in chat).
- Demo accounts use the public password `Demo@123`; remove demo data before real use.
- Patient links are secret 144-bit tokens; anyone with the link sees that patient's record.

## 11. Security hardening + design refresh (2026-11-29)
**Security (audit → fixes, each covered by an e2e test)**
- Upgraded Next.js 15.5.9 → 15.5.29 (critical/high advisories: DoS, cache poisoning, CSP-nonce XSS), zod 3 → 4, sharp; remaining `npm audit` item is PostCSS bundled inside Next (build-time only, not reachable by attackers).
- **Supabase Data API lock-down** (migration 005): RLS enabled on every table (deny-all) and no grants for `anon`/`authenticated`; `migrate` re-checks this on every deploy and fails the build if any table is exposed.
- **Web-push SSRF closed:** subscription endpoints must be https on genuine push services (FCM, Mozilla, Apple, Windows); re-checked before sending; 5 devices per appointment; rate-limited.
- **Sessions:** `AUTH_SECRET` is mandatory in production (no default secret); JWT carries issuer/audience and a `token_version`; every request re-checks user/role/clinic/suspension/version in the database; cookie is `__Host-` prefixed in production.
- **Login:** constant-time for unknown accounts (was 67 ms vs 0 ms), account lock-out and per-IP limits stored in Postgres (works across serverless instances), failed logins are audited.
- **Passwords:** self-service change (revokes all other sessions), strength rules for every create/reset path, admin reset/disable revokes sessions.
- **CSRF:** Origin / Sec-Fetch-Site checks on every state-changing route, request-size cap, `Cache-Control: no-store` on API responses.
- **Headers:** CSP with per-request nonce (no `unsafe-inline` scripts), HSTS, X-Frame-Options DENY, Permissions-Policy (microphone only for dictation), COOP.
- **Access control:** doctors can no longer fetch private links of other doctors' patients and never receive patient links in queue/list responses.
- **Other:** `window.opener` severed on WhatsApp/Telegram tabs; demo-account buttons hidden unless `NEXT_PUBLIC_DEMO_LOGINS=1`; super admin can delete a clinic (typed-slug confirmation).

**Design**
- New visual system: Plus Jakarta Sans + IBM Plex Sans Arabic (self-hosted), gradient/glow tokens for light and dark, glass surfaces, refined buttons/inputs/chips/modals.
- Sidebar with clinic card, accent rail and user card; mobile bottom navigation.
- Login with animated live-queue phone preview.
- Overview: greeting hero + doctor "lanes" with day-progress bars. Live Queue: "Now serving" hero with timer ring. Doctor dashboard: current-patient hero with timer ring.
- Patient app: brand-gradient ticket card, progress ring for patients ahead, ETA, 4-step progress.

## 12. Nurse role + clinical doctor workspace
- **Nurse role** (`/nurse`): triage board in four lanes (expected today → arrived, needs vitals → ready for doctor → with the doctor), allergy alerts on cards, "Arrived" (check-in) and **Record vitals** (blood pressure, pulse, temperature, SpO₂, respiratory rate, weight, height with automatic BMI, blood sugar, chief complaint with voice dictation, nurse notes). Out-of-range values are highlighted live. Saving also checks the patient in and refreshes the doctor's screen. Patients page with vitals history. Nurses cannot see or write prescriptions, cancel/start visits, or open booking/admin endpoints.
- Reception creates / disables nurses (Settings → Staff); super admin can add nurses from Accounts. Disabling revokes the session immediately.
- Migration `006`: `nurse` role and `vitals` table (RLS on). Demo nurse `nurse@nilecare.demo` with sample readings.
- **Doctor workspace** redesigned as a clinical master-detail view: patient list (triage badges, abnormal vitals, allergy markers) + snapshot of the selected patient (timer ring while in consultation, allergy / chronic-condition alerts, vitals with flags and chief complaint, recent visits, last prescription, start/end, open record & prescribe, postpone, cancel).
- Reception sees that triage was done, but not allergies or nurse notes; patients never see vitals in their app.
- 139 end-to-end checks.

## 13. Prescription pad, voice entry and data forms
- **Voice dictation rewritten:** live "hearing…" preview, auto-restart while speaking, duplicate-result suppression (Android), clear errors (mic blocked, no mic, no network, language), spoken punctuation in Arabic and English (فاصلة، نقطة، سطر جديد / comma, period, new line), language switch while listening.
- **Dictate a whole medicine:** "أوجمنتين ألف مجم مرتين يومياً لمدة سبعة أيام بعد الأكل" / "Augmentin 1 gram twice daily for 7 days after meals" is split into name, dose, frequency, duration and instructions (Arabic number words and Arabic-Indic digits understood, original spelling of the name kept). Per-row mic too.
- **Prescription pad:** paper-style card with patient/date header, numbered medicine cards, one-tap chips for dose / frequency / duration / instructions, autocomplete from the doctor's own history (`/api/meds`), follow-up quick buttons (3 days, 1 week, 2 weeks, 1 month), sticky save bar.
- **Add / edit patient form:** grouped sections (patient details, medical file, current visit), segmented controls for gender and contact method, blood-type chips, visit-type cards with icons, voice input on allergies / chronic conditions / notes / visit reason, `+20` prefix, sticky action bar.
- 150 end-to-end checks (voice parser covered by tests).

## 14. Design system v3 — "Clinical Ink"
Replaced the gradient/glow look with a flat, professional system: ink-navy sidebar with mint accent, cool-mist canvas, white hairline-bordered cards, deep-teal primary, tighter radii and density, Manrope + IBM Plex Sans Arabic, flat KPI tiles with a colour bar, compact status chips, ECG-line brand mark and motif (login, overview, now-serving, doctor workspace), boarding-pass style patient ticket with perforation, refreshed dark mode.

## 15. Reception nurse & lean doctor workspace
- **Nurse workspace** (`/nurse`): add patient (full form incl. allergies/chronic), WhatsApp / Telegram / copy-link sending, call button, record vitals, and every queue action (check-in, start, end, skip, postpone, cancel, no-show). New `/nurse/calendar`; `/nurse/patients` gets add + WhatsApp + history.
- **Doctor workspace** is now clinical only: counts (today / done / remaining), patient list, vitals snapshot, start/end consultation timer and prescription. Add-patient, postpone/cancel and sending moved to the nurse.
- API: appointments, slots, patients and share endpoints accept the nurse role; prescriptions, doctor admin, staff and clinic settings stay closed (e2e: 153 checks).
- Add/edit patient form simplified: medical file (blood type, allergies, chronic, notes) and visit-details textarea removed; visit time is now a grid of the doctor's available slots (tap to pick, tap again for "earliest").
- Time slots shown in 12-hour format (3:00 PM / 3:00 م).
- **Editable patient message**: reception (Settings → Message) and nurses (`/nurse/settings`) can edit the WhatsApp/Telegram text per language with variables `{patient} {clinic} {doctor} {date} {time} {ticket} {link}` (`{link}` required), live preview, reset to default. API `/api/clinic/message`.
- Share dialogs now open in the UI language and the language selector follows the message actually shown (159 e2e checks).
- **Prescription print layout** fixed to a true A5 sheet (148×210 mm): proper margins, bordered patient strip, signature pinned to the bottom of the page, long prescriptions flow onto extra A5 pages without overlapping the signature (verified by rendering to PDF).
- **Prescription: lab tests & imaging.** Doctors add requested tests (CBC, HbA1c, …) and imaging (X-ray, ultrasound, …) by tapping common ones, typing, or dictating; they print on the Rx, show in the visit history and in the patient app. Migration 007, `orders` on prescriptions (161 e2e checks).
- **Print fixed**: the rest of the app is removed from the print flow (it caused blank extra sheets), the prescription fills the whole sheet (A5; scales to A4 if the printer forces it), signature at the bottom, 1 sheet for short prescriptions and 2+ only when the content needs it. Turn off "Headers and footers" in the browser print dialog to remove the date/URL line.

## 16. Domain, security audit & full system test
- New address **https://smartclinical.vercel.app** (`APP_URL` updated so patient links use it; the old address keeps working).
- **Security test-suite** `npm run test:security` (231 attacks): auth on every endpoint, full role × endpoint matrix, tenant isolation, mass assignment, JWT forgery (alg=none, foreign key, tampered payload, wrong audience, expired, ghost user, escalated role, revoked version), login brute force & enumeration, input fuzzing on every write endpoint, SQL injection, stored XSS, CSRF/CORS, tracking-link abuse, headers, sensitive files, source maps, open redirect, body-size limits, booking race conditions.
- Fixed from the audit: malformed JSON / invalid ids / invalid dates returned HTTP 500 → now clean 400 without database details; **logout now revokes the token server-side** (a copied cookie stops working — `revoked_sessions`, migration 008); PostCSS advisory (bundled in Next.js) patched via `overrides` → `npm audit`: 0 vulnerabilities.
- **UI test** `npm run test:ui`: every screen for every role in Arabic/English, light/dark, desktop/phone (82 page views, 429 checks: no console errors, no 5xx, no horizontal overflow, sign-out works).
- **Load test** `npm run test:load`: 60 concurrent users → 351 req/s, p95 377 ms, 0 errors.

## 17. Supabase removed → Firebase (Firestore)
- Database moved from PostgreSQL/Supabase to **Cloud Firestore** (project `smart-clinical`, europe-west4, free tier). All SQL replaced by a small Firestore layer (`lib/db.ts`); API contracts unchanged, so the UI is unchanged.
- Patient display fields and the latest vitals are copied onto appointments (one read per queue row); patients carry search tokens (Arabic-normalised name prefixes + phone digits) and visit counters.
- Ticket numbers and slot capacity are reserved inside Firestore transactions (`ticket_counters`) → no double booking under concurrency.
- Realtime: every change bumps `live/{clinicId}`; SSE streams watch it with `onSnapshot` (works across instances). Day queues are cached per instance until that counter moves; the live account check is cached 10 s per instance.
- Security: `firestore.rules` deny every client (server-only Admin SDK); composite indexes in `firestore.indexes.json`; logout revocation, rate limits and push subscriptions moved to Firestore.
- Hosting target: **Firebase App Hosting** (`apphosting.yaml`, secrets in Secret Manager; needs the Blaze plan). First login creates the platform owner from the `adminEmail`/`adminPassword` secrets.
- Local dev/tests use the Firestore emulator. Results on Firestore: e2e 162/162, security 231/231, UI 429/429, load 0 errors.

## 18. Indexed search & pagination, monthly AI analysis, demo month
- **Every filter/search runs in Firestore, not in the browser**: patients (name/phone search tokens + gender + "has allergies"), appointments (date range + doctor + status + patient/ticket search), audit log (entity). Each combination has a composite index in `firestore.indexes.json`, deployed once from the terminal: `firebase deploy --only firestore:indexes`.
- **Pagination, 10 per page** with page numbers (1 2 … n), total count via Firestore `count()`: patient directories (reception, doctor, nurse) and the audit log. Search typing is debounced to save reads.
- **Monthly AI analysis** (Reports → "Analyse last 30 days"): aggregated numbers only (no patient data) sent to Claude (`claude-opus-5-5`, server-side refusal fallback on), Egyptian-Arabic or English summary, findings and recommendations; cached per clinic per day, max 8 runs/day. Without `ANTHROPIC_API_KEY` a deterministic rule-based analysis is shown instead.
- **Demo scenario**: seed now generates a realistic month (30 days, busier Sundays and evenings, lateness patterns, visit reasons, 31 patients) so reports and the analysis have real-looking data.
- Visit duration per doctor stays in Settings → Doctors (average visit length, hours, breaks, days).
- Tests: e2e 180/180, security 239/239, UI 429/429.
