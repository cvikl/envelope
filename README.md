# Envelope

**Answer a debt collection letter without handing your identity to the cloud.**

Envelope is a web app for Chrome. You photograph a US debt collection letter (or open a built-in sample). Text recognition and Gemini Nano, running in your browser through Firebase AI Logic, read it, find the dispute deadline, check it against the federal checklist and link every fact to the line it came from. Envelope then builds a tiny typed packet, made only of codes, booleans and bounded numbers, and shows it to you under the heading **What leaves this device**. Only after you approve it does Gemini in the cloud, through the same Firebase AI Logic SDK with Google Search grounding, explain your options from current CFPB sources. The reply letter is assembled by plain code from the CFPB's own sample letters, and your details are filled in on your device.

Most hybrid apps use the on-device model as a fallback for when the network drops. Envelope uses Firebase AI Logic's hybrid inference as an enforceable privacy boundary: the device reads the letter, the cloud reads only a packet you have seen, and plain code decides everything that matters.

> Demo video: [YouTube link] · Hosted app: [link] · Platform: Web (Chrome on desktop, 139 or later)

## Why this matters

The CFPB received about 207,800 debt collection complaints in 2024, and the most common issue was attempts to collect debt not owed (CFPB, FDCPA Annual Report 2025). A collector's validation notice must state the end date of a dispute period, and a written dispute sent in time makes the collector stop collecting until it has sent verification. The notice is confusing, and everything on it (full name, address, account number, amount) is exactly what nobody should paste into a chatbot.

Two users: the person who has just opened a validation notice, and the legal aid clinic or financial counsellor triaging a pile of them without sending clients' identities to a third party.

## How Envelope uses hybrid inference

The mode for every task is chosen by how sensitive its input is, then by what it needs.

| Task | Where | Firebase AI Logic mode | Why this mode and no other |
|---|---|---|---|
| Read the photo into numbered lines with positions | Device | Plain code (text recognition in the browser) | Text recognition is the authority for where each fact sits on the page, so tap-to-highlight never depends on a model |
| Classify the letter, recover the deadline, map the checklist items, each pointing at a line | Device | `ONLY_ON_DEVICE`, structured output (`responseConstraint`) | Raw letter text must never have a cloud path. Gemini Nano reads prose a fixed pattern can miss, and plain code rejects any reference to a line that does not exist |
| Mark what stays private, for the privacy screen | Device | Plain code | Patterns mark names, addresses, account and reference numbers, amounts and dates so the user can see what stays, and every request is scanned for them. The boundary does not depend on this step |
| Check the checklist, count days, compare with the device date | Device | Plain code | A deadline must never depend on a model |
| Answer a question chip | Device first | `PREFER_ON_DEVICE` | Fast, free, offline. The input is the packet and an enum, so the cloud fallback is safe by construction |
| Explain the federal rules and options with sources | Cloud | `ONLY_IN_CLOUD`, Google Search grounding | Needs the stronger model and current official sources with dates. Receives only the approved packet |
| Explain each response option in plain words | Cloud first | `PREFER_IN_CLOUD` | Better wording in the cloud; offline it falls back to the device, which is safe because the input is the packet |
| Assemble the reply letter and fill in the user's details | Device | Plain code | The operative wording comes only from the CFPB's sample letters. No model writes or edits it, and no model sees the real details |

Every model result carries a badge, **On this device** or **In the cloud**, taken from the SDK's `inferenceSource` report. When Gemini Nano is not available, the letter is read by a fixed-rules reader on the device and the screen says so; it never falls back to the cloud (`ONLY_ON_DEVICE` refuses instead).

## Privacy is structural

- **The packet schema is compiled into the app** (`src/core/schema.ts`): six fields (kind of letter, dispute window open, days remaining, checklist items not found, kind of debt, the user's goal) and no unconstrained or user-generated text field. Every value is an allowlisted code, a boolean or a bounded integer. Any field a model invents is dropped.
- **The guard** (`src/core/guard.ts`) checks the packet against the schema, then scans the serialised request for every value marked on the letter and every detail the user types (spacing, case and partial numbers allowed for), long digit strings, amounts, e-mail addresses, phone numbers and lines of the letter. A failure is blocked with a reason on screen.
- **Wording rules in code** (`src/core/wording.ts`): model text that says the user does not owe a debt, that a notice is invalid or non-compliant, that a debt is time-barred, or that advises paying or settling is refused, and Envelope's built-in CFPB text is shown instead.
- **At the network boundary** (`src/evidence.ts`), the exact body the Firebase AI Logic SDK hands to `fetch` is scanned again and recorded for the **Request evidence** screen; a body that fails is not sent. It can be compared with the same request in Chrome DevTools > Network.
- **Remote Config can only tighten** (`src/core/policy.ts`): switch cloud features off, pick a model from a compiled list. It can never add a field.
- **No backend of our own.** No server, database, account or case store. The cloud path goes through Firebase AI Logic with App Check.
- **Grounded-source gate** (`src/core/grounding.ts`): works on the grounding metadata, not the prose. A segment of the answer counts as guidance only when one of its sources resolves to an approved publisher (consumerfinance.gov first). Everything else is shown as general information. If nothing rests on an approved source, a built-in panel summarising CFPB pages carries the guidance. Google's Search suggestions are displayed as required.
- **Court documents stop the app.** Deterministic signals (court caption, case or docket number, summons, plaintiff/defendant, hearing, answer deadline) trigger: *"Envelope detected signals that this may be a court document. It will not prepare a debt collection reply."* A single weaker signal asks the user to confirm before going on. Gemini Nano may add a signal; it is never the only basis for the stop.

What we claim, precisely: in the automated tests at the SDK boundary (`tests/sdk.test.ts`), no letter line, saved identity value, amount, e-mail, phone number or account identifier appeared in any Firebase AI Logic request body.

## What a judge can check in two minutes

1. Open the app in Chrome, tick **Guided two-minute walkthrough** (or add `?judge`), open **Validation notice with a printed date**.
2. The deadline card comes first, with the line it came from; tap it and the line lights up on the page. The badge says where the read ran.
3. **Next**, pick **I do not recognise this debt**, and see **What leaves this device**: the letter on the left, the packet on the right.
4. **Approve and explain**: the explanation arrives with official sources and the retrieval date. Open **Request evidence**: the real request body, beside the compiled schema.
5. **Next**: the reply letter, built from the CFPB sample it names. Then open **Court summons** from the start screen: Envelope stops.

## Run it

Requirements: Node 20+, Chrome on desktop 139+. Built and tested on Chrome 158 on Linux (x86-64).

```bash
npm install
cp .env.example .env.local      # add your Firebase web config (or leave it: device-only mode)
npm run dev                     # http://localhost:5173
```

**Gemini Nano in Chrome.** Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, then press **Download Gemini Nano** on Envelope's start screen. Chrome needs free disk space for the model; see the Chrome documentation for the current requirement.

**Firebase.** Create a Firebase project on the free Spark plan, add a web app, open **AI Logic** and choose the **Gemini Developer API**. App Check is enforced for Firebase AI Logic: for local work set `VITE_APPCHECK_DEBUG=true` and register the debug token printed in the console (**Security > App Check > Apps > Manage debug tokens**); for the hosted app register reCAPTCHA and set the site key. Optional Remote Config parameters: `cloud_enabled`, `emergency_off`, `options_cloud_enabled`, `chips_cloud_fallback`, `cloud_model` (one of the models compiled into `src/core/policy.ts`).

**Deploy** (optional): `npm run build`, then `npx firebase-tools deploy --only hosting`.

## Tests and evaluation

```bash
npm test          # unit tests + integration tests through the Firebase AI Logic SDK
npm run eval      # renders 60 fictional letters x 3 photo variants, reads them, scores against the truth
```

`npm run eval` writes `out/eval-rules.json` (the results below are kept in `docs/results/`); `node scripts/offline-check.mjs` reads three samples with the browser switched offline. With Gemini Nano available, `node scripts/eval.mjs --serve out/eval-dist --reader nano` runs the same set through Gemini Nano.

The test set (`src/samples/letters.ts`) is fictional: 30 validation notices in the format of the CFPB model notice and the dispute wording collectors take from 15 U.S.C. 1692g (12 state the deadline only as prose), 15 court papers, and 15 confusing non-court letters (settlement offers, payment reminders, hospital statements). The skewed and dim variants are synthetic, not photographs.

Measured on 29 Nov 2026 with the **fixed-rules reader** (the baseline; Gemini Nano's run on the same set is not in this table yet), device date 2026-11-29, every letter rendered and read by text recognition in a headless Chrome:

| Measure | Clean | Skewed | Dim |
|---|---|---|---|
| Dispute deadline correct or sent to "Needs review" (30 notices) | 30/30 | 30/30 | 30/30 |
| of which sent to "Needs review" | 3 | 3 | 3 |
| Wrong dates shown as confirmed | 0 | 0 | 0 |
| Printed end dates read correctly (18) | 18/18 | 18/18 | 18/18 |
| Prose-only deadlines recognised as a rule (12) | 9/12 | 9/12 | 9/12 |
| Checklist states matching the letter | 262/270 | 262/270 | 262/270 |
| Court papers stopped (15) | 15/15 | 15/15 | 15/15 |
| Non-court letters wrongly stopped (15) | 0/15 | 0/15 | 0/15 |
| Median text recognition per page | 1.2 s | 1.3 s | 1.2 s |

The three prose deadlines the fixed rules miss all use the same wording ("Federal law gives you thirty days after you receive this letter to dispute..."). In the first run (`docs/results/eval-rules-before-review-fixes.json`) those three showed "No dispute deadline found"; we then changed the rule so that a validation notice without a found deadline is always sent to "Needs review", and re-ran (`docs/results/eval-rules.json`). The synthetic skew and dimming were mild and did not change the result. The real CFPB notice and the offline run are in `docs/results/real-rules.json` and `docs/results/offline.json`; screenshots in `docs/results/screens/`.

On a real document, the CFPB's own Model Validation Notice (page 3 of the CFPB PDF): the printed end date (August 28, 2020) was read from the right line and flagged as passed, the notice was classed as a validation notice, and the court check stayed clear. The fixed rules marked two items that are on the page, fees and payments since the itemization date, as not found: the notice's two-column layout merges into single lines. That is the kind of page Gemini Nano is in Envelope to read.

## Scope

Envelope supports English-language US consumer debt validation notices, one page at a time, and the federal Regulation F checklist as observed states: found, not found in the reviewed text, unresolved, not applicable. It does not handle court documents, state-law conclusions, limitation periods, compliance rulings, settlement advice or free-form drafting, and it never sends anything for you. It explains the user's options and the CFPB's guidance; it is not legal advice. The CFPB notes that its sample letters are not legal advice either.

## Sources

- CFPB, *What should I do when a debt collector contacts me?* and its five sample letters (consumerfinance.gov, page last reviewed Oct 15, 2026)
- CFPB, *Debt Collection Model Forms: Model Validation Notice* (Regulation F, Appendix B)
- CFPB, *Can a debt collector still collect a debt after I've disputed it?*
- 15 U.S.C. 1692g, Validation of debts
- Firebase AI Logic documentation: hybrid inference for web apps, Grounding with Google Search, App Check

## Team

Timotej Cvikl, University of Ljubljana: computer science, software engineering. Bernard Liu, University of Cambridge: IP and technology governance.

Built for #BuildHybridAI 2026 during the submission period.

## Licence

MIT, see [LICENSE](LICENSE).
