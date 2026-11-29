# Envelope

**Your letter stays in this browser. Five codes and a number go to the cloud.**

Envelope helps a person in the United States answer a debt collection letter. Gemini Nano reads the letter inside Chrome. Plain code checks what it found and builds a six-field packet with no free text. The person sees that packet, and only after they approve it does Gemini in the cloud explain their options with current sources. Plain code then assembles a reply from the CFPB's own sample letters.

Built for #BuildHybridAI 2026 with Firebase AI Logic hybrid inference. Platform: Web, Chrome on desktop.

- Live app: {{HOSTED_URL}}
- Film: {{YOUTUBE_URL}}
- Not legal advice. Envelope reports what it found in a letter. It never says whether a debt is owed or a notice is valid.

## Every model call, and why it uses that mode

| Task | Where | Mode | Why this mode and no other | File |
|---|---|---|---|---|
| Classify the letter, recover the deadline, map the checklist | Device | `ONLY_ON_DEVICE`, structured output | The raw letter must never have a cloud path | `src/ai/read.ts` |
| Check the record, count the days, build the packet | Device | plain code | A deadline must never depend on a model | `src/core/record.ts`, `src/core/dates.ts`, `src/lib/disputeLine.ts` |
| Answer a question chip | Device first | `PREFER_ON_DEVICE` | The input is the packet and a fixed question, so the cloud fallback is safe by construction | `src/ai/packetCalls.ts` |
| Explain the rules and options with sources | Cloud | `ONLY_IN_CLOUD`, Search grounding | Needs current official sources. Receives only the approved packet | `src/ai/packetCalls.ts` |
| Explain each reply option in plain words | Cloud first | `PREFER_IN_CLOUD` | Better wording in the cloud. Offline it falls back to the device, which is safe | `src/ai/packetCalls.ts` |
| Assemble the reply | Device | plain code | The wording comes only from CFPB sample letters. No model writes it | `src/core/template.ts` |

The four model instances are created once, one per mode, in `src/ai/firebase.ts`. The letter text is passed to the on-device model and to nothing else: only `src/ai/read.ts` imports it, and only `src/ai/packetCalls.ts` imports the other three, each call taking the guarded packet as its only data. A test fails if any other file imports them (`test/isolation.test.ts`).

Every result carries a badge taken from the SDK's own `inferenceSource` report: **On this device** or **In the cloud**. If Gemini Nano is not ready, a rules-only reader runs on the device and the badge says **Fixed rules on this device**; the letter never falls back to the cloud, because `ONLY_ON_DEVICE` refuses instead.

## What can leave the browser

```json
{"notice_type":"VALIDATION_NOTICE","window_open":true,"days_remaining":23,"items_not_found":["ITEMIZATION"],"debt_category":"MEDICAL","user_goal":"DO_NOT_RECOGNISE"}
```

Five codes and one number. The schema in `src/core/packet.ts` has no field that accepts free text, so a name, an address, an account number or a line of the letter has nowhere to travel. `src/core/guard.ts` validates the packet and scans the outbound prompt immediately before every cloud call. A second scan runs on the exact request body the Firebase AI Logic SDK hands to the network (`src/lib/evidence.ts`): it checks every value marked on the letter, every line of the letter and the details the person types for the reply, and a body that fails is not sent. The **Request evidence** screen shows each body that was sent, to compare with Chrome DevTools, Network.

Other safeguards, all plain code:

- **Court documents stop the app** (`src/core/court.ts`, plus `src/lib/courtLines.ts`, which also stops on a summons alone and asks the person to confirm when there is a single weaker signal).
- **Grounded-source gate** (`src/lib/grounding.ts`): a sentence counts as guidance only when its grounding source resolves to an approved official publisher, consumerfinance.gov first. Otherwise a built-in panel written from CFPB pages carries the guidance. Google's Search suggestions are shown as required.
- **Wording rules** (`src/lib/wording.ts`): model text that says a debt is not owed, a notice is invalid or non-compliant, a debt is time-barred, or that advises paying, is refused.
- **Remote Config** has one flag, `cloud_enabled`. It can only switch the cloud off.
- **No backend of our own.** No server, database or account. The cloud path is Firebase AI Logic with App Check.

## Check it yourself in two minutes

1. Open the live app in Chrome on desktop and pick a sample letter.
2. Turn Wi-Fi off. The letter is still read, and the result carries the badge "On this device".
3. Turn Wi-Fi on, open DevTools, go to Network, choose a goal and press "Approve and explain". The request body holds the six fields and the fixed instructions, nothing else.

## Run it

Requirements: Chrome desktop 139 or later with `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` enabled (press **Download Gemini Nano** on the start screen once), and Node 20 or later. Built and tested on Chrome 158 on Linux.

```
npm install
npm test
npm run dev
```

**Firebase.** Create a project, add a web app, open **AI Logic** and choose the **Gemini Developer API** (no billing needed). Copy `.env.example` to `.env.local` and paste the web app config. App Check is enforced for Firebase AI Logic: for local work keep `VITE_APPCHECK_DEBUG=true` and register the debug token printed in the browser console (**App Check, Apps, Manage debug tokens**); for the hosted app register reCAPTCHA Enterprise and set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`. Optional Remote Config: a Boolean `cloud_enabled`. Without a config the app runs on the device only and says so.

**Deploy:** `npm run build`, then `npx firebase-tools deploy --only hosting`.

## Tests

`npm test` runs {{TEST_COUNT}} tests: Bernard's 29 core tests (packet, guard, dates, review, court stop, rules baseline, template, prompts), the scans and the grounding gate, the import isolation rule, and integration tests through the real Firebase AI Logic SDK with Chrome's on-device model and the network replaced by test doubles (`test/sdk.test.ts`). The integration tests show the read making no request at all, and the cloud body holding only the fixed instructions and the six fields.

## Compare: Gemini Nano against a rules-only reader

The same letters, read by Gemini Nano on the device and by a rules-only reader (`src/core/rulesBaseline.ts`), and checked by the same plain code. A deadline counts only when plain code confirms the exact printed date. All letters are fictional and were written by us. Measured in Chrome 158 on Linux on {{MEASURED_ON}}; raw answers in `docs/results/`.

{{COMPARE_TABLE}}

## Limits

- Tested in Chrome on desktop only.
- Federal rules only. No state law.
- The court-document stop detects common signals. It does not recognise every court document.
- The sample letters are fictional, and the photo path was tested on rendered letters, not photographs.
- Not reviewed by a lawyer.

## Team

Timotej Cvikl, University of Ljubljana: computer science, software engineering. Bernard Liu, University of Cambridge: IP and technology governance. Jeremy Wong, advisor: security.

## Licence

Apache 2.0. See `LICENSE`.
