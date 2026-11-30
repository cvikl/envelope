# Envelope

**Your letter stays in this browser. Five codes and a number go to the cloud.**

Envelope helps a person in the United States answer a debt collection letter. Gemini Nano reads the letter inside Chrome. Plain code checks what it found and builds a six-field packet with no free text. The person sees that packet, and only after they approve it does Gemini in the cloud explain their options with current sources. Plain code then assembles a reply from the CFPB's own sample letters.

Built for #BuildHybridAI 2026 with Firebase AI Logic hybrid inference. Platform: Web, Chrome on desktop.

- Live: https://envelope-706fd.web.app (the pitch) and https://envelope-706fd.web.app/app (the app; Chrome on desktop, Gemini Nano needs the flag below)
- Film: added when the film is published.
- Not legal advice. Envelope reports what it found in a letter. It never says whether a debt is owed or a notice is valid.

## The four model calls

Firebase AI Logic for web has four inference modes. Envelope uses each one for a reason that can be stated in one line.

| Task | Mode | Why this mode and no other |
|---|---|---|
| Read the letter into a typed record | `ONLY_ON_DEVICE`, structured output | The raw letter must never have a cloud path |
| Answer a fixed question chip | `PREFER_ON_DEVICE` | Works offline. The input is the packet and a fixed question, so the cloud fallback is safe by construction |
| Explain the four reply options | `PREFER_IN_CLOUD` | Better wording in the cloud. Offline it falls back to the device, which is safe for the same reason |
| Explain the rules with sources | `ONLY_IN_CLOUD`, from the built-in CFPB register (Search grounding on a paid plan) | Cites only verified official entries. Receives only the approved packet and public CFPB text |
| Check, count, build the packet, assemble the reply | plain code | A deadline and a letter must never depend on a model |

Files: the read is `src/ai/read.ts`; the three packet calls are `src/ai/packetCalls.ts`; the plain code is `src/core/` (record, dates, packet, guard, template) and `src/lib/` (the extra checks below).

The four model instances are created once, one per mode, in `src/ai/firebase.ts`: the on-device reader at page load on a Firebase app with no App Check, and the three packet models, with App Check, only on the first cloud call after the person presses Approve. The letter text is passed to the on-device model and to nothing else: only `src/ai/read.ts` imports it, and only `src/ai/packetCalls.ts` imports the other three, each call taking the guarded packet as its only data. A test fails if any other file imports them (`test/isolation.test.ts`).

Every result carries a badge taken from the SDK's own `inferenceSource` report: **On this device** or **In the cloud**. If Gemini Nano is not ready, a rules-only reader runs on the device and the badge says **Fixed rules on this device**; the letter never falls back to the cloud, because `ONLY_ON_DEVICE` refuses instead.

## What can leave the browser

```json
{"notice_type":"VALIDATION_NOTICE","window_open":true,"days_remaining":3,"items_not_found":[],"debt_category":"MEDICAL","user_goal":"DO_NOT_RECOGNISE"}
```

Five codes and one number. The schema in `src/core/packet.ts` has no field that accepts free text, so a name, an address, an account number or a line of the letter has nowhere to travel. `src/core/guard.ts` validates the packet and scans the outbound prompt immediately before every cloud call. A second scan runs on the exact request body the Firebase AI Logic SDK hands to the network (`src/lib/evidence.ts`): it checks every value marked on the letter, every line of the letter and the details the person types for the reply, and a body that fails is not sent. The **Request evidence** screen shows each body that was sent, to compare with Chrome DevTools, Network.

Other safeguards, all plain code:

- **Court documents stop the app** (`src/core/court.ts`, plus `src/lib/courtLines.ts`, which also stops on a summons alone and asks the person to confirm when there is a single weaker signal).
- **Grounded-source gate** (`src/lib/grounding.ts`): a sentence counts as guidance only when its grounding source resolves to an approved official publisher, consumerfinance.gov first. Otherwise a built-in panel written from CFPB pages carries the guidance. Google's Search suggestions are shown as required.
- **Wording rules** (`src/lib/wording.ts`): model text that says a debt is not owed, a notice is invalid or non-compliant, a debt is time-barred, or that advises paying, is refused.
- **Remote Config** has one flag, `cloud_enabled`. It can only switch the cloud off.
- **No backend of our own.** No server, database or account. The cloud path is Firebase AI Logic with App Check.
- **Nothing reaches Google before Approve.** App Check and its reCAPTCHA script, Remote Config and the cloud models start on the first cloud call, so loading the app and reading a letter make no request to Google.

## Check it yourself in two minutes

1. Open https://envelope-706fd.web.app/app in Chrome on desktop and press "Read the example letter".
2. Turn Wi-Fi off. The letter is still read, and the result carries the badge "On this device".
3. Turn Wi-Fi on, open DevTools, go to Network, choose a goal: nothing has gone to Google yet. Press "Approve and explain". The request body holds the six fields and the fixed instructions, nothing else.

## Run it

Requirements: Chrome desktop 139 or later with `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` enabled (press **Download Gemini Nano** on the start screen once), and Node 20 or later. Built and tested on Chrome 158 on Linux.

```
npm install
npm test
npm run dev
```

**Firebase.** Create a project, add a web app, open **AI Logic** and choose the **Gemini Developer API** (no billing needed). Copy `.env.example` to `.env.local` and paste the web app config. App Check is enforced for Firebase AI Logic: for local work keep `VITE_APPCHECK_DEBUG=true` and register the debug token printed in the browser console (**App Check, Apps, Manage debug tokens**); for the hosted app register reCAPTCHA Enterprise and set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`. Optional Remote Config: a Boolean `cloud_enabled`. Without a config the app runs on the device only and says so.

**Deploy:** `npm run build`, then `npx firebase-tools deploy --only hosting`.

**Measure it yourself:** `npm run eval:serve`, open http://localhost:5174/eval.html in Chrome with Gemini Nano ready, and in the console run `await runCompare({ reader: "nano", set: "extended", today: "2026-11-29" })`.

## Tests

`npm test` runs 73 tests: the 29 core tests of the v9 core (packet, guard, dates, review, court stop, rules baseline, template, prompts; one adapted when the CFPB templates were filled), the scans and the grounding gate, the import isolation rule, and integration tests through the real Firebase AI Logic SDK with Chrome's on-device model and the network replaced by test doubles (`test/sdk.test.ts`). The integration tests show the read making no request at all, and the cloud body holding only the fixed instructions and the six fields.

## Compare: Gemini Nano against a rules-only reader

The same letters, read by Gemini Nano on the device and by a rules-only reader (`src/core/rulesBaseline.ts`), and checked by the same plain code. A deadline counts only when plain code confirms the exact printed date. All letters are fictional and were written by us. Measured in Chrome 158 on Linux on 29 November 2026, with the device date fixed at that day; every raw answer is in `docs/results/` and `docs/results/SUMMARY.txt` re-scores them (`node scripts/score.mjs <file>`).

Two plain-code steps run on every reading, from either reader, before anything is shown: `src/lib/normalise.ts` (a quoted date that sits one line away from the line the model named is moved to that line; a "date" that is really a number of days becomes "only a rule is stated") and `src/lib/disputeLine.ts` (a date is confirmed only on a line about disputing, never on a line about paying). Then `reviewRecord` and the checklist check decide (`src/lib/checkFacts.ts`: a line with "As of", a date and an amount is the itemization date; a line with "Between" and amounts, or "you were charged", is the itemization; a "RE:" line naming a company is the creditor; on these, plain code wins over the model). Both steps were added on 29 Nov after the first runs on these letters, so the letters are not a held-out test.

| On the 60-letter set (18 printed deadlines, 12 stating only a 30-day rule, 15 court papers, 15 other collection letters) | Gemini Nano | Rules-only reader |
|---|---|---|
| Printed deadlines confirmed, right date | 18 of 18 | 18 of 18 |
| Wrong dates confirmed | 0 | 0 |
| Letters with only a 30-day rule, recognised as a rule with its line | 12 of 12 | 0 of 12 (it cannot) |
| Court papers stopped (plain code, before any reading) | 15 of 15 | 15 of 15 |
| Without the two plain-code steps: wrong dates confirmed | 7 | 12 |
| Median time per letter | 18.8 s | under 1 ms |

On the ten letters in the Compare panel, three runs of Gemini Nano: 4 of 4 printed deadlines in every run (the rules-only reader: 3 of 4; it misses "Last day to dispute in writing: Friday, December 18, 2026"), the 30-day rule recognised in 4, 4 and 3 of 4 letters, and 0 wrong dates in every run. Gemini Nano's answers vary from run to run; plain code is what keeps the varying answers from becoming wrong dates.

What this means: on these letters Gemini Nano's edge over fixed rules is reading the deadline in wording a pattern does not expect and naming the 30-day rule when no date is printed. The safety against wrong dates comes from the plain-code checks, for both readers.

## A real public document

The CFPB's own model validation notice ([PDF](https://files.consumerfinance.gov/f/documents/cfpb_debt-collection_model-validation-notice.pdf)), read by text recognition in the browser and then by Gemini Nano (one of the start-screen options): Gemini Nano pointed at the right line for the dispute date ("Call or write to us by August 28, 2020") and plain code marked it "Needs review: more than a year in the past", which is the right answer today. On its checklist, Gemini Nano first reported the collector's and the creditor's names as not found although the letter shows them; plain code now turns such a "not found" into "Unresolved" when the letter visibly carries the item, so it never reaches the packet as missing. The checklist is the least reliable part of the on-device read; the deadline is the part plain code checks hardest.

## Limits

- Tested in Chrome on desktop only.
- Federal rules only. No state law.
- The court-document stop detects common signals. It does not recognise every court document, and it also stops on a collection letter that merely mentions a summons.
- The sample letters are fictional and were written by us. The photo path uses text recognition in the browser and was not tested on photographs of real letters.
- The CFPB publishes no sample letter for a debt already paid, so Envelope offers the CFPB's "Here's how to contact me" letter in its place; all four goals end in a printable CFPB letter.
- Not reviewed by a lawyer.
- The hosted app runs on the free plan (`npm run build:free`, `VITE_GROUNDING=false`). Gemini in the cloud explains the rules from Envelope's register of official CFPB guidance (`src/lib/register.ts`): it receives the six coded fields and the register entries that match them, cites an entry after every sentence, and plain code keeps a sentence as guidance only when the entry it cites exists, then shows that entry's consumerfinance.gov source. `npm run build` with a paid project switches the same step to Grounding with Google Search and the approved-publisher gate (`src/lib/grounding.ts`).

## Team

Timotej Cvikl, University of Ljubljana: computer science, software engineering. Bernard Liu, University of Cambridge: IP and technology governance. Jeremy Wong, advisor: security.

## Licence

Apache 2.0. See `LICENSE`.
