import "./style.css";
import { deviceStatus, downloadNano, getRuntime, type DeviceStatus } from "./ai";
import { CAPTURE_WARNING, COURT_HELP_URL, COURT_STOP_MESSAGE, courtDecision, type CourtSignal, type CourtState } from "./core/court";
import { deviceDate, humanDate } from "./core/dates";
import { buildPacket, decide, type Findings } from "./core/decide";
import { classify, PLAIN } from "./core/errors";
import type { Extraction } from "./core/extraction";
import { checkPacket } from "./core/guard";
import { CHIP_LABEL, CHIP_LOCAL, itemLabel, officialGuidance, OPTION_LOCAL, GUIDANCE_READ_ON, type GuidancePoint } from "./core/guidance";
import type { GateResult } from "./core/grounding";
import type { Line } from "./core/lines";
import { reminderIcs } from "./core/reminder";
import { markPrivate, type Marked } from "./core/privacy";
import { PACKET_JSON_SCHEMA, QUESTION_CHIPS, USER_GOALS, type Packet, type QuestionChip, type UserGoal } from "./core/schema";
import { assembleLetter, EMPTY_DETAILS, letterToText, TEMPLATES, type Details } from "./core/templates";
import { installCapture, onRequest, requests, setSecrets } from "./evidence";
import { answerChip, explain, explainOption } from "./explain";
import { recognise, warmOcr } from "./ocr";
import { nanoRead, rulesRead, type CallTrace } from "./reader";
import { BUILT_IN, BUILT_IN_LABEL, buildLetters } from "./samples/letters";
import { renderLetter } from "./samples/render";

installCapture();

type Step = "start" | "reading" | "court" | "result" | "goal" | "leaves" | "explain" | "reply" | "evidence";

interface State {
  step: Step;
  device: DeviceStatus;
  downloading: number | null;
  imageUrl: string | null;
  imageW: number;
  imageH: number;
  lines: Line[];
  ocrMs: number;
  progress: string;
  extraction: Extraction | null;
  rules: Extraction | null;
  findings: Findings | null;
  rulesFindings: Findings | null;
  trace: CallTrace[];
  readerNote: string | null;
  court: { state: CourtState; signals: CourtSignal[] } | null;
  marked: Marked[];
  courtOverride: boolean;
  highlight: number | null;
  goal: UserGoal | null;
  packet: Packet | null;
  approved: boolean;
  explanation: { gate: GateResult; inferenceSource: string; cached: string | null } | null;
  explainError: string | null;
  explaining: boolean;
  option: { text: string; inferenceSource: string } | { local: GuidancePoint } | null;
  chips: Partial<Record<QuestionChip, { text: string; inferenceSource: string } | { local: GuidancePoint; note: string }>>;
  details: Details;
  judge: boolean;
  compare: boolean;
}

const S: State = {
  step: "start",
  device: "no-api",
  downloading: null,
  imageUrl: null,
  imageW: 1,
  imageH: 1,
  lines: [],
  ocrMs: 0,
  progress: "",
  extraction: null,
  rules: null,
  findings: null,
  rulesFindings: null,
  trace: [],
  readerNote: null,
  court: null,
  marked: [],
  courtOverride: false,
  highlight: null,
  goal: null,
  packet: null,
  approved: false,
  explanation: null,
  explainError: null,
  explaining: false,
  option: null,
  chips: {},
  details: { ...EMPTY_DETAILS },
  judge: new URLSearchParams(location.search).has("judge"),
  compare: false,
};

const app = document.getElementById("app")!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const STEPS: [Step, string][] = [
  ["result", "Read"],
  ["goal", "Goal"],
  ["leaves", "What leaves"],
  ["explain", "Explain"],
  ["reply", "Reply"],
];

function badge(source: string | null | undefined): string {
  if (source === "on_device") return `<span class="badge device">On this device</span>`;
  if (source === "in_cloud") return `<span class="badge cloud">In the cloud</span>`;
  return "";
}

function judgeTip(text: string): string {
  return S.judge ? `<aside class="judge"><strong>Judge path.</strong> ${text}</aside>` : "";
}

function stepBar(): string {
  if (["start", "reading", "court"].includes(S.step)) return "";
  const idx = STEPS.findIndex(([s]) => s === S.step);
  return `<nav class="steps">${STEPS.map(([, l], i) => `<span class="${i === idx ? "on" : i < idx ? "done" : ""}">${i + 1}. ${l}</span>`).join("")}<button class="link" data-go="evidence">Request evidence (${requests().length})</button></nav>`;
}

function render(): void {
  const body = {
    start: viewStart,
    reading: viewReading,
    court: viewCourt,
    result: viewResult,
    goal: viewGoal,
    leaves: viewLeaves,
    explain: viewExplain,
    reply: viewReply,
    evidence: viewEvidence,
  }[S.step]();
  app.innerHTML = `<header class="top"><a href="#" data-go="start" class="brand">Envelope</a><span class="tag">Answer the letter. Keep your identity.</span></header>${stepBar()}<main>${body}</main>`;
  bind();
  if (S.step === "explain" && S.explanation?.gate.searchEntryPointHtml) {
    const host = document.getElementById("search-suggestions");
    if (host && !host.shadowRoot) host.attachShadow({ mode: "open" }).innerHTML = S.explanation.gate.searchEntryPointHtml;
  }
}

// ---------- Start ----------

function deviceLine(): string {
  const d = S.device;
  if (d === "available") return `<li class="ok">Gemini Nano is ready in this browser.</li>`;
  if (d === "downloadable" || d === "downloading")
    return `<li class="warn">Gemini Nano is not downloaded yet. ${S.downloading !== null ? `Downloading ${Math.round(S.downloading * 100)} %` : `<button data-act="download">Download Gemini Nano</button>`} Until it is ready, Envelope reads the letter with fixed rules on this device and says so.</li>`;
  return `<li class="warn">Gemini Nano is not available in this browser. Envelope reads the letter with fixed rules on this device instead, and the letter still stays on this device.</li>`;
}

function viewStart(): string {
  const samples =
    BUILT_IN.map((id) => `<button class="sample" data-sample="${id}">${esc(BUILT_IN_LABEL[id])}</button>`).join("") +
    `<button class="sample" data-sample="CFPB">The CFPB's own model validation notice (real document, dates from 2020)</button>`;
  return `
  <section class="hero">
    <h1>A debt collection letter, read on your device.</h1>
    <p class="lead">Envelope finds the dispute deadline and checks the letter against the federal checklist on this device. Only a short packet of codes, which you see first, goes to the cloud for a sourced explanation. Your reply is assembled from the CFPB's own sample letters.</p>
    <p class="warning-line">${esc(CAPTURE_WARNING)}</p>
    <label class="primary file">Photograph or choose a letter<input type="file" accept="image/*" capture="environment" data-act="file" hidden></label>
    <h2>Or open a built-in sample</h2>
    <p class="muted">The first four samples are fictional: invented names, addresses and accounts, in the format of the CFPB's model validation notice. The last is the CFPB's published model notice itself (Regulation F, Appendix B).</p>
    <div class="samples">${samples}</div>
    <label class="toggle"><input type="checkbox" data-act="judge" ${S.judge ? "checked" : ""}> Guided two-minute walkthrough</label>
  </section>
  <section class="preflight"><h2>This device</h2><ul>
    ${deviceLine()}
    <li class="ok">Text recognition runs in this browser (no upload).</li>
    <li class="${cloud.ready ? "ok" : "warn"}">${cloud.ready ? `Cloud explanation available after your approval (App Check: ${cloud.appCheck}; Remote Config: ${cloud.rc}).` : "Cloud explanation is switched off in this copy. Everything on this device still works."}</li>
  </ul></section>`;
}

// ---------- Reading ----------

function viewReading(): string {
  return `<section class="center" role="status" aria-live="polite"><div class="spinner"></div><p class="lead">${esc(S.progress)}</p><p class="muted">The letter does not leave this device while it is read.</p></section>`;
}

async function startFromCanvas(canvas: HTMLCanvasElement): Promise<void> {
  S.imageUrl = canvas.toDataURL("image/png");
  S.imageW = canvas.width;
  S.imageH = canvas.height;
  S.step = "reading";
  S.progress = "Reading the page into numbered lines on this device…";
  render();
  const { lines, ms } = await recognise(canvas);
  S.lines = lines;
  S.ocrMs = ms;
  S.marked = markPrivate(lines);
  setSecrets({ savedDetails: S.marked.map((m) => m.value), letterLines: lines.map((l) => l.text) });
  S.rules = rulesRead(lines);
  S.rulesFindings = decide(S.rules, lines, deviceDate(), "rules");
  S.device = await deviceStatus();
  if (S.device === "available") {
    S.progress = "Gemini Nano is reading the lines on this device…";
    render();
    try {
      const r = await nanoRead(lines);
      S.extraction = r.extraction;
      S.trace = r.trace;
      S.findings = decide(r.extraction, lines, deviceDate(), "gemini-nano");
      S.readerNote = null;
    } catch (e) {
      S.extraction = S.rules;
      S.findings = S.rulesFindings;
      S.readerNote = PLAIN[classify(e) === "unknown" ? "on-device-unavailable" : classify(e)];
    }
  } else {
    S.extraction = S.rules;
    S.findings = S.rulesFindings;
    S.readerNote =
      S.device === "downloadable" || S.device === "downloading"
        ? "Gemini Nano is not downloaded in this browser yet, so the letter was read by fixed rules on this device. The letter still stays on this device."
        : PLAIN["on-device-unavailable"];
  }
  S.court = courtDecision(lines, S.extraction?.classify.court_signal_lines ?? []);
  S.courtOverride = false;
  S.step = S.court.state === "CLEAR" ? "result" : "court";
  render();
}

async function openSample(id: string): Promise<void> {
  if (id === "CFPB") {
    const img = new Image();
    img.src = `${import.meta.env.BASE_URL}cfpb-model-validation-notice.png`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    await startFromCanvas(c);
    return;
  }
  const letter = buildLetters(deviceDate()).find((l) => l.id === id)!;
  await startFromCanvas(renderLetter(letter, "clean"));
}

async function openFile(f: File): Promise<void> {
  const bmp = await createImageBitmap(f);
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  await startFromCanvas(c);
}

// ---------- Court ----------

function viewCourt(): string {
  const c = S.court!;
  const sig = c.signals.map((s) => `<li><button class="link" data-line="${s.line}">Line ${s.line}</button>: ${esc(s.kind)}</li>`).join("");
  if (c.state === "STOP") {
    return `<section class="stop"><h1>Envelope stopped.</h1><p class="lead">${esc(COURT_STOP_MESSAGE)}</p>
      <p><a class="primary" href="${COURT_HELP_URL}" target="_blank" rel="noopener">Find legal help at LawHelp.org</a></p>
      <h2>Signals found on this device</h2><ul>${sig}</ul>${letterView()}</section>`;
  }
  return `<section class="review"><h1>Check this first.</h1><p class="lead">Envelope saw one sign that this could be a court document. If it is, Envelope is not the right tool.</p>
    <ul>${sig}</ul><div class="row"><a class="secondary" href="${COURT_HELP_URL}" target="_blank" rel="noopener">It is a court document: find help</a><button class="primary" data-act="not-court">It is not a court document, continue</button></div>${letterView()}</section>`;
}

// ---------- Result ----------

function letterView(): string {
  if (!S.imageUrl) return "";
  const boxes = S.lines
    .filter((l) => l.box)
    .map((l) => {
      const b = l.box!;
      const st = `left:${(b.x0 / S.imageW) * 100}%;top:${(b.y0 / S.imageH) * 100}%;width:${((b.x1 - b.x0) / S.imageW) * 100}%;height:${((b.y1 - b.y0) / S.imageH) * 100}%`;
      return `<span class="lbox ${S.highlight === l.n ? "hl" : ""}" style="${st}" data-line="${l.n}" title="Line ${l.n}"></span>`;
    })
    .join("");
  return `<figure class="letter"><div class="imgwrap"><img src="${S.imageUrl}" alt="The letter">${boxes}</div><figcaption>${S.lines.length} lines read on this device in ${(S.ocrMs / 1000).toFixed(1)} s</figcaption></figure>`;
}

const lineText = (n: number | null) => (n == null ? "" : (S.lines.find((l) => l.n === n)?.text ?? ""));

function deadlineCard(f: Findings): string {
  const d = f.deadline;
  const today = `Today on this device: ${humanDate(d.deviceDate)}`;
  const quote = d.line ? `<button class="quote" data-line="${d.line}">Line ${d.line}: “${esc(lineText(d.line))}”</button>` : "";
  if (d.status === "CONFIRMED" && d.flag === "past")
    return `<div class="deadline review"><p class="big">The printed dispute date has passed</p><p>Printed: <strong>${humanDate(d.iso!)}</strong>. ${today}.</p>${quote}</div>`;
  if (d.status === "CONFIRMED")
    return `<div class="deadline"><p class="big">${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"} left to dispute this</p><p>Printed end date: <strong>${humanDate(d.iso!)}</strong>. ${today}.</p>${quote}</div>`;
  if (d.status === "RULE_ONLY")
    return `<div class="deadline review"><p class="big">No printed end date</p><p>The letter states a rule instead of a date. Count from the day you received it, and act as soon as you can. ${today}.</p>${quote}<p class="needs">Needs review</p></div>`;
  if (d.status === "NEEDS_REVIEW") return `<div class="deadline review"><p class="big">Needs review</p><p>${esc(d.reason)} ${today}.</p>${quote}</div>`;
  return `<div class="deadline review"><p class="big">No dispute deadline found in the reviewed text</p><p>${today}.</p></div>`;
}

const STATE_WORDS: Record<string, string> = {
  FOUND: "found",
  NOT_FOUND_IN_REVIEWED_TEXT: "not found in the reviewed text",
  UNRESOLVED: "unresolved",
  NOT_APPLICABLE: "not applicable",
};
const TYPE_WORDS: Record<string, string> = {
  VALIDATION_NOTICE: "Validation notice",
  SETTLEMENT_OFFER: "Settlement offer",
  PAYMENT_REMINDER: "Payment reminder",
  MENTIONS_EARLIER_LITIGATION: "Letter that mentions earlier litigation",
  OTHER_COLLECTION_LETTER: "Other collection letter",
  UNRESOLVED: "Unresolved",
};

function readerLine(f: Findings): string {
  if (f.reader === "gemini-nano") {
    const src = S.trace.every((t) => t.inferenceSource === "on_device") ? "on_device" : "mixed";
    return `<p class="reader">${src === "on_device" ? badge("on_device") : ""} Read by Gemini Nano through Firebase AI Logic in ${S.trace.length} small structured calls, then checked by plain code.</p>`;
  }
  return `<p class="reader"><span class="badge rules">Fixed rules on this device</span> ${esc(S.readerNote ?? "")}</p>`;
}

function compareView(): string {
  if (!S.compare || !S.rulesFindings || !S.findings) return "";
  const show = (f: Findings) => {
    const d = f.deadline;
    return d.status === "CONFIRMED" ? `${humanDate(d.iso!)} (line ${d.line})` : d.status === "RULE_ONLY" ? `Rule only (line ${d.line})` : d.status === "NONE" ? "No date found" : "Needs review";
  };
  const nano = S.findings.reader === "gemini-nano" ? show(S.findings) : "Gemini Nano is not available here";
  return `<div class="compare"><div><h3>Fixed rules</h3><p>${esc(show(S.rulesFindings))}</p></div><div><h3>Gemini Nano</h3><p>${esc(nano)}</p></div></div>`;
}

function viewResult(): string {
  const f = S.findings!;
  const items = f.items
    .map((i) => `<li class="${i.needsReview ? "needs-row" : ""}"><span>${esc(itemLabel(i.item))}</span><span class="state">${STATE_WORDS[i.state]}${i.needsReview ? " · needs review" : ""}</span>${i.line ? `<button class="link" data-line="${i.line}">line ${i.line}</button>` : ""}</li>`)
    .join("");
  return `${judgeTip(`The deadline card comes first. Tap the quoted line or any “line” link: the line lights up on the page. ${f.reader === "gemini-nano" ? "Gemini Nano read this on this device; the badge comes from the SDK's report." : "Gemini Nano is not available here, so fixed rules read this on this device."} Reading works with the network off once the page has loaded.`)}
  ${S.court?.state === "REVIEW" && S.courtOverride ? `<p class="needs">You confirmed this is not a court document.</p>` : ""}
  <div class="split"><div>${deadlineCard(f)}${readerLine(f)}
    <p><strong>${esc(TYPE_WORDS[f.noticeType])}</strong>${f.debtCategory !== "UNRESOLVED" ? ` · ${esc(f.debtCategory.replace(/_/g, " ").toLowerCase())} debt` : ""}</p>
    ${f.noticeType !== "VALIDATION_NOTICE" ? `<p class="caution">This does not look like a validation notice. The federal dispute period starts with a validation notice, so the deadline and checklist may not apply to this letter. You can still use the CFPB's sample letters.</p>` : ""}
    <h2>Federal checklist, as observed</h2><ul class="items">${items}</ul>
    <p class="muted">Envelope reports what it found and did not find in the reviewed text. It does not decide whether a notice is valid or whether a debt is owed.</p>
    <label class="toggle"><input type="checkbox" data-act="compare" ${S.compare ? "checked" : ""}> Compare with the fixed-rules reader</label>${compareView()}
    <button class="primary" data-go="goal">Next: what do you want to do?</button>
    <p class="warning-line small">${esc(CAPTURE_WARNING)}</p></div>
    <div>${letterView()}</div></div>`;
}

// ---------- Goal ----------

function viewGoal(): string {
  return `${judgeTip("Pick “I do not recognise this debt”. The choice becomes one code in the packet.")}<h1>What do you want to do?</h1>
    <div class="goals">${USER_GOALS.map((g) => `<button class="goal ${S.goal === g ? "on" : ""}" data-goal="${g}"><strong>${esc(TEMPLATES[g].title)}</strong><span>${esc(OPTION_LOCAL[g].text)}</span></button>`).join("")}</div>
    <p class="muted">Each choice is one of the CFPB's five sample letters.</p>`;
}

// ---------- What leaves ----------

const PACKET_WORDS: Record<keyof Packet, string> = {
  notice_type: "Kind of letter",
  window_open: "Dispute window open",
  days_remaining: "Days remaining",
  not_found: "Checklist items not found",
  debt_category: "Kind of debt",
  user_goal: "Your goal",
};

function viewLeaves(): string {
  const p = S.packet!;
  const g = checkPacket(p);
  const rows = (Object.keys(PACKET_WORDS) as (keyof Packet)[]).map((k) => `<tr><th>${PACKET_WORDS[k]}</th><td><code>${esc(JSON.stringify(p[k]))}</code></td></tr>`).join("");
  const stays = ["The photo and every line of the letter", "The collector's and creditor's names", "The amount and the account number", "The dates printed on the letter", "Your name, address and state", "Everything you type into the reply letter"];
  return `${judgeTip("This is the boundary. Left: the letter, names and numbers visible. Right: everything that would leave. Press Approve, then open Request evidence to see the real body that was sent.")}
  <h1>What leaves this device</h1>
  <div class="split"><div>${letterView()}</div><div>
    <table class="packet">${rows}</table>
    <p class="${g.ok ? "ok" : "stopline"}">${g.ok ? "Guard: passed. Every value is an allowed code, a true/false or a bounded number. There is no text field." : `Guard: blocked. ${esc(g.reasons.join(" "))}`}</p>
    <h2>Stays on this device</h2><ul>${stays.map((s) => `<li>${s}</li>`).join("")}</ul>
    ${markedView()}
    <p class="muted">After you approve, this packet is processed by Gemini in the cloud through Firebase AI Logic, with Google Search grounding. Envelope has no server, database or account of its own. ${monitoringLine()}</p>
    ${cloud.ready ? `<div class="row"><button class="primary" data-act="approve" ${g.ok ? "" : "disabled"}>Approve and explain</button><button class="secondary" data-act="keep-local">Keep it on this device</button></div>` : `<p class="offline-note">The cloud step is switched off in this copy.</p><button class="primary" data-act="keep-local">Continue on this device</button>`}
  </div></div>`;
}

function markedView(): string {
  if (!S.marked.length) return "";
  const kinds = [...new Set(S.marked.map((m) => m.kind))];
  return `<details><summary>Marked on this letter by plain code: ${S.marked.length} values (${kinds.join(", ")}). Every request is scanned for each of them.</summary><ul class="marked">${S.marked
    .map((m) => `<li><button class="link" data-line="${m.line}">line ${m.line}</button> ${esc(m.kind)}: <code>${esc(m.value)}</code></li>`)
    .join("")}</ul></details>`;
}

function monitoringLine(): string {
  return import.meta.env.VITE_AI_MONITORING_OFF_VERIFIED === "true"
    ? "Firebase AI monitoring is off for this project (configuration screenshot in the repository)."
    : "Firebase AI monitoring status for this project has not been verified yet.";
}

// ---------- Explain ----------

function sourceLinks(s: { uri: string; title: string; publisher: string | null }[]): string {
  const seen = new Set<string>();
  return s
    .filter((x) => (seen.has(x.uri) ? false : (seen.add(x.uri), true)))
    .map((x) => `<a href="${esc(x.uri)}" target="_blank" rel="noopener">${esc(x.publisher ?? x.title)}</a>`)
    .join(", ");
}

function guidanceList(points: GuidancePoint[]): string {
  return `<ul class="guidance">${points.map((p) => `<li>${esc(p.text)} <a href="${p.url}" target="_blank" rel="noopener">${esc(p.source)}</a></li>`).join("")}</ul>`;
}

function viewExplain(): string {
  const p = S.packet!;
  let main = "";
  if (S.explaining) main = `<div class="center"><div class="spinner"></div><p>Gemini in the cloud is looking up current CFPB guidance for this packet…</p></div>`;
  else if (S.explanation) {
    const e = S.explanation;
    const g = e.gate;
    main = `<p class="reader">${badge(e.inferenceSource)} Gemini through Firebase AI Logic, grounded with Google Search. Sources retrieved ${humanDate(g.retrievedOn)}.${e.cached ? ` <span class="needs">Cached explanation from ${esc(e.cached)}: the live call failed just now.</span>` : ""}</p>
      ${g.operative.length ? `<h2>From official sources</h2><ul class="guidance">${g.operative.map((s) => `<li>${esc(s.text)} <span class="src">${sourceLinks(s.sources.filter((x) => x.approved))}</span></li>`).join("")}</ul>` : ""}
      ${g.general.length ? `<details><summary>General information, not tied to an approved official source (${g.general.length})</summary><ul class="general">${g.general.map((s) => `<li>${esc(s.text)}${s.sources.length ? ` <span class="src">${sourceLinks(s.sources)}</span>` : ""}</li>`).join("")}</ul></details>` : ""}
      ${g.status !== "ok" ? `<h2>Official CFPB guidance</h2><p class="muted">No part of the cloud answer rested on an approved official source, so Envelope's built-in CFPB summary carries the guidance (CFPB pages read ${humanDate(GUIDANCE_READ_ON)}).</p>${guidanceList(officialGuidance(p))}` : ""}
      <div id="search-suggestions"></div>`;
  } else {
    main = `${S.explainError ? `<p class="needs">${esc(S.explainError)}</p>` : `<p class="muted">You kept the packet on this device. Nothing was sent.</p>`}
      <h2>Official CFPB guidance</h2><p class="muted">Envelope's built-in summary of CFPB pages read ${humanDate(GUIDANCE_READ_ON)}.</p>${guidanceList(officialGuidance(p))}`;
  }
  const opt = S.option;
  const optHtml = !opt ? "" : "local" in opt ? `<p>${esc(opt.local.text)} <a href="${opt.local.url}" target="_blank" rel="noopener">${esc(opt.local.source)}</a></p>` : `<p>${badge(opt.inferenceSource)} ${esc(opt.text)}</p><p class="muted">General explanation by Gemini, not tied to an official source. It is not legal advice.</p>`;
  const chips = QUESTION_CHIPS.map((c) => {
    const a = S.chips[c];
    const ans = !a ? "" : "local" in a ? `<p class="chip-a">${esc(a.local.text)} <a href="${a.local.url}" target="_blank" rel="noopener">${esc(a.local.source)}</a> <span class="muted">${esc(a.note)}</span></p>` : `<p class="chip-a">${badge(a.inferenceSource)} ${esc(a.text)} <span class="muted">(general explanation, no source attached)</span></p>`;
    return `<div><button class="chip" data-chip="${c}">${esc(CHIP_LABEL[c])}</button>${ans}</div>`;
  }).join("");
  return `${judgeTip("Under “From official sources”, every sentence rests on an approved official source, with the retrieval date. The answers about your choice and the questions below are general explanations without a source and say so. Badges come from the SDK's report of where each answer ran. Questions run on this device first.")}
    <h1>Your options, explained</h1>${main}
    <h2>About your choice: ${esc(TEMPLATES[S.goal!].title)}</h2>${optHtml}
    <h2>Questions</h2><div class="chips">${chips}</div>
    <button class="primary" data-go="reply">Next: assemble the reply letter</button>`;
}

async function runExplain(): Promise<void> {
  S.explaining = true;
  S.explainError = null;
  render();
  const secrets = { savedDetails: detailValues(), letterLines: S.lines.map((l) => l.text) };
  setSecrets(secrets);
  const key = `envelope.cache.${JSON.stringify(S.packet)}`;
  try {
    const r = await explain(S.packet!, secrets);
    S.explanation = { gate: r.gate, inferenceSource: r.inferenceSource, cached: null };
    try {
      localStorage.setItem(key, JSON.stringify({ at: new Date().toLocaleString(), gate: r.gate, inferenceSource: r.inferenceSource }));
    } catch {
      /* storage full or blocked: no cache, nothing else changes */
    }
  } catch (e) {
    const hit = localStorage.getItem(key);
    if (hit) {
      const c = JSON.parse(hit);
      S.explanation = { gate: c.gate, inferenceSource: c.inferenceSource, cached: c.at };
    } else {
      S.explanation = null;
      S.explainError = PLAIN[classify(e)];
    }
  }
  S.explaining = false;
  render();
  try {
    S.option = await explainOption(S.packet!, S.goal!, secrets);
  } catch {
    S.option = { local: OPTION_LOCAL[S.goal!] };
  }
  render();
}

async function runChip(c: QuestionChip): Promise<void> {
  const secrets = { savedDetails: detailValues(), letterLines: S.lines.map((l) => l.text) };
  setSecrets(secrets);
  if (!S.approved || !cloud.ready) {
    // Kept on the device: only an on-device answer would be allowed; without Gemini Nano, the built-in answer.
    if (S.device !== "available") {
      S.chips[c] = { local: CHIP_LOCAL[c], note: "Built-in answer: Gemini Nano is not available here and you kept the packet on this device." };
      render();
      return;
    }
  }
  try {
    S.chips[c] = await answerChip(S.packet!, c, secrets, S.approved && cloud.ready);
  } catch (e) {
    S.chips[c] = { local: CHIP_LOCAL[c], note: `Built-in answer. ${PLAIN[classify(e)]}` };
  }
  render();
}

// ---------- Reply ----------

function detailValues(): string[] {
  const d = S.details;
  return [d.yourName, d.yourAddress, d.collectorAddress, d.accountNumber, d.lawyerContact, d.allowedMail, d.allowedPhone, ...S.marked.map((m) => m.value)].filter((v) => v.trim());
}

const FIELDS: [keyof Details, string, UserGoal[] | null][] = [
  ["yourName", "Your name", null],
  ["yourAddress", "Your return address", null],
  ["date", "Date", null],
  ["collectorName", "Debt collector name", null],
  ["collectorAddress", "Debt collector address", null],
  ["accountNumber", "Account number for the debt, if you have it", null],
  ["contactMethod", "They contacted you by (phone or mail)", null],
  ["contactDate", "On (date)", null],
  ["debtDescription", "How they identified the debt", null],
  ["lawyerContact", "Your lawyer's contact information", ["CONTACT_MY_LAWYER_ONLY"]],
  ["allowedMail", "Mailing address they may use", ["LIMIT_HOW_YOU_CONTACT_ME"]],
  ["allowedPhone", "Phone number and convenient times", ["LIMIT_HOW_YOU_CONTACT_ME"]],
];

function viewReply(): string {
  const L = assembleLetter(S.goal!, S.details);
  const form = FIELDS.filter(([, , only]) => !only || only.includes(S.goal!))
    .map(([k, label]) => `<label>${label}<input data-field="${k}" value="${esc(String(S.details[k]))}" autocomplete="off"></label>`)
    .join("");
  const extra =
    S.goal === "STOP_CONTACTING_ME"
      ? `<label class="toggle"><input type="checkbox" data-flag="alsoDispute" ${S.details.alsoDispute ? "checked" : ""}> Also say that I dispute the debt</label>`
      : S.goal === "LIMIT_HOW_YOU_CONTACT_ME"
        ? `<label class="toggle"><input type="checkbox" data-flag="employerProhibits" ${S.details.employerProhibits ? "checked" : ""}> My employer prohibits these calls at work</label>`
        : "";
  const d = S.findings!.deadline;
  return `${judgeTip("No model wrote this. The wording is the CFPB sample letter; your details are filled in on this device and never sent.")}
  <h1>Your letter</h1>
  <div class="split"><div class="form"><p class="muted">These details stay on this device. They are only used to fill in the letter.</p>${form}${extra}</div>
  <div><article class="page" id="letter">${L.header.map((h) => `<div>${esc(h) || "&nbsp;"}</div>`).join("")}<p>${esc(L.salutation)}</p>${L.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}${L.closing.map((c) => `<div>${esc(c)}</div>`).join("")}</article>
  <p class="muted">${esc(L.basedOn)}</p>
  <div class="row"><button class="primary" data-act="print">Print</button>${d.status === "CONFIRMED" && d.flag !== "past" ? `<button class="secondary" data-act="ics">Add a reminder to my calendar</button>` : ""}<button class="secondary" data-act="copy">Copy text</button></div>
  <p>Send it by certified mail or another method that shows when it was received, and keep a copy. Envelope never sends anything for you.</p></div></div>`;
}

// ---------- Evidence ----------

function viewEvidence(): string {
  const rs = requests();
  const list = rs.length
    ? rs
        .map((r) => {
          let pretty = r.body;
          try {
            pretty = JSON.stringify(JSON.parse(r.body), null, 2);
          } catch {
            /* not JSON: shown as is */
          }
          return `<article class="req"><p><strong>${esc(r.endpoint)}</strong> · ${new Date(r.at).toLocaleTimeString()} · ${r.bytes} bytes · guard ${r.guard}${r.reasons.length ? `: ${esc(r.reasons.join(" "))}` : ""}</p><pre>${esc(pretty)}</pre></article>`;
        })
        .join("")
    : `<p>No request has been sent from this page yet.</p>`;
  return `${judgeTip("These are the exact bodies the Firebase AI Logic SDK handed to the network, captured at the fetch boundary. Chrome DevTools > Network shows the same requests. Headers (API key, App Check token) are not shown.")}
    <h1>Request evidence</h1><p class="muted">Every request to the Firebase AI Logic endpoint from this page, recorded before it left. The guard ran on each body; a body that failed would not have been sent.</p>
    <div class="split"><div>${list}</div><div><h2>Packet schema compiled into the app</h2><pre>${esc(JSON.stringify(PACKET_JSON_SCHEMA, null, 2))}</pre></div></div>
    <button class="secondary" data-act="back">Back</button>`;
}

// ---------- Events ----------

let previous: Step = "start";

function bind(): void {
  app.querySelectorAll<HTMLElement>("[data-go]").forEach((el) =>
    el.addEventListener("click", (ev) => {
      ev.preventDefault();
      const to = el.dataset.go as Step;
      if (to === "start") reset();
      if (to === "evidence") previous = S.step;
      if (to === "goal" && !S.findings) return;
      S.step = to;
      render();
      window.scrollTo(0, 0);
    }),
  );
  app.querySelectorAll<HTMLElement>("[data-sample]").forEach((el) => el.addEventListener("click", () => openSample(el.dataset.sample!).catch(fail)));
  app.querySelectorAll<HTMLElement>("[data-line]").forEach((el) =>
    el.addEventListener("click", () => {
      S.highlight = Number(el.dataset.line);
      render();
      document.querySelector(".lbox.hl")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }),
  );
  app.querySelectorAll<HTMLElement>("[data-goal]").forEach((el) =>
    el.addEventListener("click", () => {
      S.goal = el.dataset.goal as UserGoal;
      S.packet = buildPacket(S.findings!, S.goal);
      S.option = null;
      S.chips = {};
      prefill();
      S.explanation = null;
      S.approved = false;
      S.step = "leaves";
      render();
    }),
  );
  app.querySelectorAll<HTMLElement>("[data-chip]").forEach((el) => el.addEventListener("click", () => runChip(el.dataset.chip as QuestionChip)));
  app.querySelectorAll<HTMLInputElement>("[data-field]").forEach((el) =>
    el.addEventListener("input", () => {
      (S.details as unknown as Record<string, string>)[el.dataset.field!] = el.value;
      setSecrets({ savedDetails: detailValues(), letterLines: S.lines.map((l) => l.text) });
      const L = assembleLetter(S.goal!, S.details);
      const page = document.getElementById("letter");
      if (page) page.innerHTML = `${L.header.map((h) => `<div>${esc(h) || "&nbsp;"}</div>`).join("")}<p>${esc(L.salutation)}</p>${L.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}${L.closing.map((c) => `<div>${esc(c)}</div>`).join("")}`;
    }),
  );
  app.querySelectorAll<HTMLInputElement>("[data-flag]").forEach((el) =>
    el.addEventListener("change", () => {
      (S.details as unknown as Record<string, boolean>)[el.dataset.flag!] = el.checked;
      render();
    }),
  );
  const act = (name: string, fn: (el: HTMLElement) => void) => app.querySelectorAll<HTMLElement>(`[data-act="${name}"]`).forEach((el) => el.addEventListener(el instanceof HTMLInputElement ? "change" : "click", () => fn(el)));
  act("file", (el) => {
    const f = (el as HTMLInputElement).files?.[0];
    if (f) openFile(f).catch(fail);
  });
  act("judge", (el) => {
    S.judge = (el as HTMLInputElement).checked;
    render();
  });
  act("compare", (el) => {
    S.compare = (el as HTMLInputElement).checked;
    render();
  });
  act("not-court", () => {
    S.courtOverride = true;
    S.step = "result";
    render();
  });
  act("download", () => {
    S.downloading = 0;
    render();
    downloadNano((p) => {
      S.downloading = p;
      render();
    })
      .then(async () => {
        S.downloading = null;
        S.device = await deviceStatus();
        render();
      })
      .catch(() => {
        S.downloading = null;
        render();
      });
  });
  act("approve", () => {
    S.approved = true;
    S.step = "explain";
    runExplain();
  });
  act("keep-local", () => {
    S.approved = false;
    S.explanation = null;
    S.explainError = null;
    S.option = { local: OPTION_LOCAL[S.goal!] };
    S.step = "explain";
    render();
  });
  act("print", () => window.print());
  act("copy", () => navigator.clipboard?.writeText(letterToText(assembleLetter(S.goal!, S.details))));
  act("ics", () => {
    const blob = new Blob([reminderIcs(S.findings!.deadline.iso!)], { type: "text/calendar" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dispute-reminder.ics";
    a.click();
  });
  act("back", () => {
    S.step = previous;
    render();
  });
}

/** Fills the reply's details from what was read on this device. Never sent anywhere. */
function prefill(): void {
  const loc = S.findings?.local;
  const d = S.details;
  if (!d.date) d.date = humanDate(deviceDate());
  if (loc?.collector && !d.collectorName) d.collectorName = loc.collector.replace(/\s+is a debt collector.*$/i, "").trim();
  if (loc?.reference && !d.accountNumber) d.accountNumber = (loc.reference.match(/(?:reference|account(?: no\.?| number| #)?)\s*:?\s*([A-Za-z0-9-]{3,})/i)?.[1] ?? "").trim();
  setSecrets({ savedDetails: detailValues(), letterLines: S.lines.map((l) => l.text) });
}

function reset(): void {
  Object.assign(S, { step: "start", imageUrl: null, lines: [], extraction: null, rules: null, findings: null, rulesFindings: null, trace: [], court: null, highlight: null, goal: null, packet: null, approved: false, explanation: null, explainError: null, option: null, chips: {}, details: { ...EMPTY_DETAILS }, compare: false });
}

function fail(e: unknown): void {
  S.step = "start";
  render();
  const p = document.createElement("p");
  p.className = "needs";
  p.textContent = `${PLAIN[classify(e)]}`;
  app.querySelector("main")?.prepend(p);
}

const cloud = { ready: false, appCheck: "off", rc: "off" };

(async () => {
  render();
  warmOcr().catch(() => undefined);
  if (import.meta.env.PROD && "serviceWorker" in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  const rt = await getRuntime();
  cloud.ready = rt.cloudReady;
  cloud.appCheck = rt.appCheck;
  cloud.rc = rt.remoteConfig;
  S.device = await deviceStatus();
  onRequest(() => S.step === "evidence" && render());
  render();
  (window as unknown as { __envelope: unknown }).__envelope = { state: S, open: openSample };
})();
