import { useEffect, useMemo, useRef, useState } from "react";
import { USER_GOALS, type UserGoal } from "./core/packet";
import { guardOutbound } from "./core/guard";
import { reviewRecord, buildPacket, type Reviewed } from "./core/record";
import type { CalendarDate } from "./core/dates";
import { courtSignals, COURT_STOP_MESSAGE } from "./core/court";
import { assembleLetter, EMPLOYER_LINE, TEMPLATES, type LetterDetails } from "./core/template";
import { QUESTION_CHIPS, chipLabel, type QuestionChip } from "./core/prompts";
import { START_SAMPLES } from "./core/samples";
import { courtDecision } from "./lib/courtLines";
import { checkDisputeLine } from "./lib/disputeLine";
import { normaliseRecord } from "./lib/normalise";
import { checkFacts } from "./lib/checkFacts";
import { shiftLines, sampleOffset } from "./lib/shiftDates";
import { numberLines, type Line } from "./lib/lines";
import { markPrivate, type Marked } from "./lib/privacy";
import { findDates, deviceDate } from "./lib/findDates";
import { officialGuidance, OPTION_LOCAL, CHIP_LOCAL, itemLabel, type GuidancePoint } from "./lib/guidance";
import { classify, PLAIN } from "./lib/errors";
import { reminderIcs } from "./lib/reminder";
import { requests, onRequest, setSecrets, type CapturedRequest } from "./lib/evidence";
import { recognise, warmOcr } from "./lib/ocr";
import { appCheckMode, cloudConfigured, deviceStatus, downloadNano, projectId, CLOUD_MODEL, GROUNDED, type DeviceStatus } from "./ai/firebase";
import { readOnDevice, readWithRules, type ReadResult } from "./ai/read";
import { answerChip, explainOptions, explainRules, setScanIdentity, Blocked, type Explanation, type ModelText } from "./ai/packetCalls";
import { Compare } from "./Compare";
import { REAL_CFPB_NOTICE, REAL_CFPB_SOURCE } from "./samples/realNotice";
import fbMark from "./assets/firebase-logomark.svg?inline";

type Screen = "start" | "reading" | "court" | "court-confirm" | "read" | "goal" | "leaves" | "explain" | "evidence" | "compare";

interface Letter {
  title: string;
  lines: Line[];
  imageUrl: string | null;
  imageSize: { w: number; h: number } | null;
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** US order for a US reader: "December 2, 2026". */
export const usDate = (d: CalendarDate) => `${MONTH_NAMES[d.m - 1]} ${d.d}, ${d.y}`;

export const todayCal = (): CalendarDate => {
  const [y, m, d] = deviceDate().split("-").map(Number);
  return { y, m, d };
};

const GOAL_TITLE: Record<UserGoal, string> = {
  DO_NOT_RECOGNISE: "I do not recognise this debt",
  NEED_MORE_INFORMATION: "I need more information",
  STOP_CONTACT: "Stop contacting me",
  HOW_TO_CONTACT_ME: "Tell them how to contact me",
};

const STEP_ORDER: Screen[] = ["start", "read", "goal", "leaves", "explain"];
const STEP_LABEL = ["Open a letter", "Read on this device", "Your goal", "What leaves this browser", "Explanation and reply"];

/** Firebase's official logomark (brand assets, firebase.google.com/brand-guidelines), shown small beside
 * every result that came through Firebase AI Logic. Logomark only, unaltered, 24 px high. */
function FirebaseMark() {
  return <img className="fb-mark" src={fbMark} width={24} height={24} alt="Firebase AI Logic" title="Firebase AI Logic" />;
}

function Badge({ source }: { source: string }) {
  if (source === "on_device") return <><span className="badge device">On this device</span><FirebaseMark /></>;
  if (source === "rules") return <span className="badge rules">Fixed rules on this device</span>;
  if (source === "in_cloud") return <><span className="badge cloud">In the cloud</span><FirebaseMark /></>;
  return <span className="badge rules">Source not reported</span>;
}

function Sources({ p }: { p: GuidancePoint }) {
  return (
    <div className="src">
      <a href={p.url} target="_blank" rel="noreferrer">{p.source}</a>
    </div>
  );
}

export function App() {
  const [screen, setScreen] = useState<Screen>("start");
  const [device, setDevice] = useState<DeviceStatus>("no-api");
  const [progress, setProgress] = useState<number | null>(null);
  const [letter, setLetter] = useState<Letter | null>(null);
  const [read, setRead] = useState<ReadResult | null>(null);
  const [reviewed, setReviewed] = useState<Reviewed | null>(null);
  const [courtWhy, setCourtWhy] = useState<string[]>([]);
  const [hl, setHl] = useState<number | null>(null);
  const [goal, setGoal] = useState<UserGoal | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [guardError, setGuardError] = useState<string[]>([]);
  const [keptLocal, setKeptLocal] = useState(false);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [options, setOptions] = useState<ModelText | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [chipAnswers, setChipAnswers] = useState<Partial<Record<QuestionChip, { text: string; source: string } | { error: string }>>>({});
  const [details, setDetails] = useState<LetterDetails | null>(null);
  const [paste, setPaste] = useState("");
  const [reqs, setReqs] = useState<CapturedRequest[]>([]);
  const [startError, setStartError] = useState<string | null>(null);
  const today = useMemo(todayCal, []);

  useEffect(() => {
    deviceStatus().then(setDevice);
    onRequest(() => setReqs(requests()));
    const t = setInterval(() => deviceStatus().then(setDevice), 4000);
    return () => clearInterval(t);
  }, []);

  const marks: Marked[] = useMemo(() => (letter ? markPrivate(letter.lines) : []), [letter]);

  // Everything the scans look for: what the letter marks as identity, and what the user typed.
  useEffect(() => {
    const typed = details ? [details.yourName, details.yourAddress, details.accountReference, details.collectorAddress].filter(Boolean) : [];
    setScanIdentity({ name: details?.yourName || undefined, address: details?.yourAddress || undefined, extra: [...marks.map((m) => m.value), ...typed] });
    setSecrets({ savedDetails: [...marks.map((m) => m.value), ...typed], letterLines: letter?.lines.map((l) => l.text) ?? [] });
  }, [marks, details, letter]);

  function reset() {
    setLetter(null); setRead(null); setReviewed(null); setGoal(null); setBody(null); setGuardError([]); setKeptLocal(false);
    setExplanation(null); setOptions(null); setCloudError(null); setChipAnswers({}); setDetails(null); setHl(null); setCourtWhy([]);
    setScreen("start");
  }

  async function open(l: Letter) {
    reset();
    setLetter(l);
    const texts = l.lines.map((x) => x.text);
    // The court stop runs first, on plain code only. The core's rule, plus one stricter rule:
    // a summons alone stops; a single weaker signal asks the user to confirm.
    const b = courtSignals(texts);
    const ours = courtDecision(l.lines);
    if (b.stop || ours.state === "STOP") {
      const byKind = new Map<string, number[]>();
      for (const sg of ours.signals) byKind.set(sg.kind, [...new Set([...(byKind.get(sg.kind) ?? []), sg.line])]);
      setCourtWhy(byKind.size ? [...byKind].map(([k, ls]) => `${k} (line${ls.length > 1 ? "s" : ""} ${ls.join(", ")})`) : b.signals);
      setScreen("court");
      return;
    }
    if (ours.state === "REVIEW") {
      setCourtWhy(ours.signals.map((s) => `${s.kind} (line ${s.line})`));
      setScreen("court-confirm");
      return;
    }
    await runRead(l);
  }

  async function runRead(l: Letter) {
    setScreen("reading");
    const texts = l.lines.map((x) => x.text);
    let r: ReadResult;
    if (device === "available") {
      try {
        r = await readOnDevice(texts);
      } catch (e) {
        r = { ...readWithRules(texts), error: `Gemini Nano could not read this letter (${PLAIN[classify(e)]}). Fixed rules were used instead.` };
      }
    } else {
      r = readWithRules(texts);
    }
    setRead(r);
    setReviewed(checkFacts(checkDisputeLine(reviewRecord(normaliseRecord(r.raw, texts), texts, today), texts), texts));
    setDetails(prefill(l, markPrivate(l.lines)));
    setScreen("read");
  }

  function chooseGoal(g: UserGoal) {
    setGoal(g);
    if (!reviewed) return;
    const g2 = guardOutbound(buildPacket(reviewed, g));
    if (g2.ok) { setBody(g2.body); setGuardError([]); } else { setBody(null); setGuardError(g2.reasons); }
  }

  async function approve() {
    if (!body) return;
    setKeptLocal(false);
    setScreen("explain");
    setCloudError(null);
    setBusy(GROUNDED ? "Asking Gemini in the cloud, with Google Search grounding…" : "Asking Gemini in the cloud…");
    try {
      setExplanation(await explainRules(body, (n) => setBusy(`The cloud did not answer. Trying again (${n} of 2)…`)));
    } catch (e) {
      setCloudError(e instanceof Blocked ? e.message : `${PLAIN[classify(e)]} The official CFPB guidance below is built into Envelope.`);
      setBusy(null);
      return; // no second request after a block or a failure
    }
    setBusy("Explaining the four reply options…");
    try {
      setOptions(await explainOptions(body));
    } catch {
      setOptions(null);
    }
    setBusy(null);
  }

  function keepLocal() {
    setKeptLocal(true);
    setExplanation(null);
    setOptions(null);
    setScreen("explain");
  }

  async function ask(chip: QuestionChip) {
    if (!body) return;
    // Kept local: nothing is sent, not even a chip (the chip model may fall back to the cloud). Built-in CFPB text only.
    if (keptLocal) {
      setChipAnswers((a) => ({ ...a, [chip]: { text: CHIP_LOCAL[chip].text, source: "built-in" } }));
      return;
    }
    try {
      const r = await answerChip(body, chip);
      setChipAnswers((a) => ({ ...a, [chip]: { text: r.text, source: r.inferenceSource } }));
    } catch (e) {
      setChipAnswers((a) => ({ ...a, [chip]: { error: e instanceof Blocked ? e.message : PLAIN[classify(e)] } }));
    }
  }

  async function onFile(f: File) {
    setScreen("reading");
    warmOcr();
    try {
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.src = url;
      await img.decode();
      const { lines } = await recognise(f);
      if (!lines.length) throw new Error("no text");
      await open({ title: f.name, lines, imageUrl: url, imageSize: { w: img.naturalWidth, h: img.naturalHeight } });
    } catch {
      setStartError("Envelope could not read text in that photo. Try a sharper photo in good light, or paste the text.");
      setScreen("start");
    }
  }

  function openPaste() {
    const lines = numberLines(paste.split(/\r?\n/).map((text) => ({ text })));
    if (lines.length) open({ title: "Pasted letter", lines, imageUrl: null, imageSize: null });
  }

  const idx = STEP_ORDER.indexOf(screen === "reading" ? "read" : screen === "evidence" ? "explain" : screen);

  return (
    <>
      <header className="top">
        <img src="/logo_light.png" alt="Envelope" onClick={reset} style={{ cursor: "pointer" }} />
        <span className="tag">Answer the letter. Keep your identity.</span>
        <span className="spacer" />
        <a className="link noprint" href="/">About</a>
        {screen !== "compare" && <button className="link noprint" onClick={() => setScreen("compare")}>Compare readers</button>}
        {reqs.length > 0 && <button className="link noprint" onClick={() => setScreen("evidence")}>Request evidence ({reqs.length})</button>}
      </header>
      {idx >= 0 && (
        <nav className="steps noprint">
          {STEP_LABEL.map((s, i) => i < idx
            // A finished step can be opened again; step 1 starts over with another letter (30 Nov 2026).
            ? <button key={s} className="link done" onClick={() => (i === 0 ? reset() : setScreen(STEP_ORDER[i]!))}>{i + 1}. {s}</button>
            : <span key={s} className={i === idx ? "on" : ""}>{i + 1}. {s}</span>)}
        </nav>
      )}
      <main>
        {screen === "start" && (
          <Start device={device} progress={progress} error={startError} paste={paste} setPaste={setPaste} openPaste={openPaste} onFile={onFile}
            onSample={(s) => open({ title: s.title, lines: numberLines(shiftLines(s.lines, sampleOffset()).map((text) => ({ text }))), imageUrl: null, imageSize: null })}
            onReal={() => open({ title: "The CFPB's model validation notice (real public document, 2020)", lines: numberLines(REAL_CFPB_NOTICE.map((text) => ({ text }))), imageUrl: null, imageSize: null })}
            onDownload={async () => {
              setProgress(0);
              try { await downloadNano((p) => setProgress(p)); } catch { /* status line shows the result */ }
              setProgress(null);
              setDevice(await deviceStatus());
            }} />
        )}

        {screen === "reading" && (<div className="center"><div className="spinner" /><p style={{ textAlign: "center" }}>Reading the letter on this device…</p></div>)}

        {screen === "court" && (
          <section className="stopbox">
            <h1>This may be a court document</h1>
            <p className="lead">{COURT_STOP_MESSAGE}</p>
            <p>Detected signals: {courtWhy.join("; ")}.</p>
            <a className="btn stop" href="https://www.lawhelp.org/" target="_blank" rel="noreferrer">Find free legal help (LawHelp.org)</a>
            <button className="btn ghost" onClick={reset}>Back to the start</button>
          </section>
        )}

        {screen === "court-confirm" && letter && (
          <section className="confirmbox">
            <h1>One court-related signal</h1>
            <p>The letter mentions: {courtWhy.join("; ")}. Envelope stops on court documents. Is this a letter from a debt collector, not from a court?</p>
            <button className="btn" onClick={() => runRead(letter)}>It is a letter from a debt collector</button>
            <button className="btn stop" onClick={() => setScreen("court")}>It may be from a court</button>
          </section>
        )}

        {screen === "read" && letter && read && reviewed && (
          <div className="grid2">
            <LetterView letter={letter} hl={hl} marks={[]} reviewLine={reviewed.deadline.state === "needs_review" ? reviewed.deadline.line ?? null : null} />
            <section>
              <p className="reader">
                <Badge source={read.source} />
                {read.source === "on_device" ? `Read by Gemini Nano in one structured call, ${(read.ms / 1000).toFixed(1)} s. Plain code checked every line it pointed at.` :
                  read.source === "rules" ? "Gemini Nano is not ready on this device, so fixed rules read the letter. They look for a printed date only." : "The reader did not report where it ran."}
              </p>
              {read.error && <p className="error">{read.error}</p>}
              <Deadline reviewed={reviewed} today={today} onLine={setHl} />
              <h2>The checklist, as found in the letter</h2>
              <ul className="facts">
                {reviewed.facts.map((f) => (
                  <li key={f.item} className={f.state === "NEEDS_REVIEW" ? "needsrow" : ""}>
                    <span>{itemLabel(f.item)}</span>
                    <span className="state">{f.state === "FOUND" ? "Found" : f.state === "NOT_FOUND" ? "Not found in the reviewed text" : f.state === "NEEDS_REVIEW" ? "Needs review" : "Unresolved"}</span>
                    {f.line && (f.state === "FOUND" || f.state === "NEEDS_REVIEW") ? <button className="link" onClick={() => setHl(f.line)}>line {f.line}</button> : <span />}
                  </li>
                ))}
              </ul>
              {reviewed.problems.length > 0 && <p className="needs small">Needs review: {reviewed.problems.map((p) => p.replace(/\b(ITEMIZATION_DATE|ITEMIZATION|CURRENT_AMOUNT|DISPUTE_END_DATE|COLLECTOR_NAME|CREDITOR_NAME)\b/g, (c) => itemLabel(c as never).toLowerCase())).join("; ")}.</p>}
              {reviewed.noticeType !== "VALIDATION_NOTICE" && read.source === "on_device" && (
                <p className="warning small">Gemini Nano reads this as {reviewed.noticeType === "SETTLEMENT_OFFER" ? "a settlement offer" : reviewed.noticeType === "PAYMENT_REMINDER" ? "a payment reminder" : "another kind of collection letter"}, not a validation notice. A validation notice is the letter that starts the 30-day dispute period.</p>
              )}
              <button className="btn" onClick={() => setScreen("goal")}>Next: what do you want to do?</button>
              <button className="btn ghost" onClick={reset}>Open another letter</button>
            </section>
          </div>
        )}

        {screen === "goal" && reviewed && (
          <section>
            <h1>What do you want to tell the collector?</h1>
            <p className="lead">Pick one. Envelope builds the packet from your choice and what was found, then shows you exactly what would leave this browser before anything is sent.</p>
            <div className="goals">
              {USER_GOALS.map((g) => (
                <button key={g} className={`goal ${goal === g ? "on" : ""}`} onClick={() => chooseGoal(g)}>
                  <h3>{GOAL_TITLE[g]}</h3>
                  <p>{OPTION_LOCAL[g].text}</p>
                </button>
              ))}
            </div>
            <p className="muted">These descriptions are built into Envelope from CFPB pages. A plain-words explanation from Gemini comes after you approve the packet.</p>
            {guardError.length > 0 && <p className="error">The guard refused the packet: {guardError.join("; ")}.</p>}
            <button className="btn" disabled={!body} onClick={() => setScreen("leaves")}>Next: see what leaves this browser</button>
            <button className="btn ghost" onClick={() => setScreen("read")}>Back</button>
          </section>
        )}

        {screen === "leaves" && letter && body && (
          <section className="leaves">
            <h1>What leaves this browser</h1>
            <p className="lead">The letter stays here. If you approve, only the six coded fields on the right go to Gemini in the cloud. The schema has no field for text, so a name, an address or a line of the letter has nowhere to travel.</p>
            <div className="grid2">
              <div>
                <h3>Stays on this device</h3>
                <LetterView letter={letter} hl={null} marks={marks} reviewLine={null} />
                <p className="muted small">Marked by plain code on this device ({marks.length}): {[...new Set(marks.map((m) => m.kind))].join(", ") || "nothing marked"}. The guard scans every outgoing request for each of them.</p>
              </div>
              <div>
                <div className="packet">
                  <h3>Leaves, if you approve</h3>
                  <PacketView body={body} />
                </div>
                <p className="who">If you approve, it is processed by the cloud model, Gemini ({CLOUD_MODEL}), through Firebase AI Logic{GROUNDED ? <> with Grounding with Google Search, followed by a second request for the four options in plain words</> : <>, which explains the rules from Envelope's register of official CFPB guidance, followed by a second request for the four options in plain words</>}. Envelope has no server, database or account of its own.</p>
                {cloudConfigured && import.meta.env.VITE_AI_MONITORING_OFF_VERIFIED === "true" && <p className="who">The team switched Firebase AI monitoring off for this project.</p>}
                {!cloudConfigured && <p className="who">The cloud is not set up in this copy, so nothing can be sent. Everything on this device still works.</p>}
                <button className="btn" disabled={!cloudConfigured} onClick={approve}>Approve and explain</button>
                <button className="btn ghost" onClick={keepLocal}>Keep it local</button>
              </div>
            </div>
          </section>
        )}

        {screen === "explain" && reviewed && goal && body && details && (
          <ExplainAndReply
            keptLocal={keptLocal} busy={busy} cloudError={cloudError} explanation={explanation} options={options} reviewed={reviewed} body={body} goal={goal}
            chipAnswers={chipAnswers} ask={ask} details={details} setDetails={setDetails} reqCount={reqs.length} showEvidence={() => setScreen("evidence")} />
        )}
        {screen === "explain" && <p className="noprint"><button className="btn ghost" onClick={reset}>Open another letter</button></p>}

        {screen === "evidence" && (
          <section>
            <h1>Request evidence</h1>
            <p className="lead">Every request this page sent to Firebase AI Logic, recorded at the network boundary with the exact body. The scan ran on each body before it left; a body that fails is never sent. Headers (API key, App Check token) are not recorded. Chrome DevTools, Network, shows the same requests independently.</p>
            {reqs.length === 0 && <p>No request has been sent.</p>}
            {reqs.map((r, i) => (
              <div key={i} className="req">
                <div><b>{r.endpoint}</b> · {r.at} · {r.bytes} bytes · scan: {r.guard === "passed" ? "passed" : `blocked (${r.reasons.join("; ")})`}</div>
                <pre>{prettyBody(r.body)}</pre>
              </div>
            ))}
            <button className="btn ghost" onClick={() => setScreen(body ? "explain" : "start")}>Back</button>
          </section>
        )}

        {screen === "compare" && <Compare device={device} today={today} onBack={() => setScreen(letter ? "read" : "start")} />}

        <p className="muted small noprint" style={{ marginTop: "3rem" }}>Envelope is not legal advice. It reports what it found in the reviewed text and never says whether a debt is owed or a notice is valid. Tested in Chrome on desktop.</p>
      </main>
    </>
  );
}

/** Model text: **bold** shown as bold, goal codes shown as their titles, nothing else interpreted. */
function Md({ text }: { text: string }) {
  const t = text.replace(/\b(DO_NOT_RECOGNISE|NEED_MORE_INFORMATION|STOP_CONTACT|HOW_TO_CONTACT_ME)\b/g, (c) => GOAL_TITLE[c as UserGoal]);
  return <>{t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p))}</>;
}

function prettyBody(b: string) {
  try { return JSON.stringify(JSON.parse(b), null, 2); } catch { return b; }
}

function PacketView({ body }: { body: string }) {
  const obj = JSON.parse(body) as Record<string, unknown>;
  return (
    <pre>
      {"{\n"}
      {Object.entries(obj).map(([k, v], i, arr) => (
        <span key={k}>{"  "}<span className="k">"{k}"</span>: {JSON.stringify(v)}{i < arr.length - 1 ? "," : ""}{"\n"}</span>
      ))}
      {"}"}
    </pre>
  );
}

function Start(props: {
  device: DeviceStatus; progress: number | null; error: string | null; paste: string; setPaste: (s: string) => void; openPaste: () => void;
  onFile: (f: File) => void; onSample: (s: { title: string; lines: string[] }) => void; onReal: () => void; onDownload: () => void;
}) {
  const { device, progress } = props;
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <section>
      <h1>Answer a debt collection letter without sending it to a server.</h1>
      <p className="lead">Gemini Nano reads the letter inside Chrome. Only six coded fields you approve go to Gemini in the cloud" for a sourced explanation". Your reply is built from the CFPB's own sample letters.</p>
      <button className="btn" onClick={() => props.onSample(START_SAMPLES[0])}>Read the example letter</button>
      <p className="muted small proofline">Built for #BuildHybridAI with Firebase AI Logic: Gemini Nano on the device, Gemini{GROUNDED ? " with Google Search" : ""} in the cloud. Measured on 60 letters: 0 wrong deadlines confirmed; 12 of 12 rule-only letters recognised (<a href="https://github.com/cvikl/envelope/tree/main/docs/results">results</a>).</p>
      <div className="judge">
        <b>For a judge, three clicks</b>
        <ol>
          <li><b>Read the example letter</b>: the deadline card with its line and the badge "On this device" (works with Wi-Fi off).</li>
          <li><b>Next</b>, pick a goal, <b>Next</b>: "What leaves this browser", six coded fields. Open DevTools, Network, then <b>Approve and explain</b>: the request body holds those fields and nothing from the letter.</li>
          <li>The sourced explanation, then the reply letter built from the CFPB sample it names.</li>
        </ol>
      </div>
      {props.error && <p className="error">{props.error}</p>}
      <p className="warning">If this document mentions a court, lawsuit, summons, hearing, case number or response deadline, Envelope is not the right tool.</p>
      <h2>Open a sample letter</h2>
      <p className="muted">Fictional letters: invented names, addresses and accounts. Their dates move with today's date, so the deadlines stay current.</p>
      <div className="grid3">
        {START_SAMPLES.map((s) => (
          <button key={s.id} className="sample" onClick={() => props.onSample(s)}>
            <b>{s.title}</b>
            <span className="muted">{s.lines[0]}</span>
          </button>
        ))}
      </div>
      <p><button className="link" onClick={props.onReal}>Or read a real public document: the CFPB's model validation notice</button> <span className="muted small">(<a href={REAL_CFPB_SOURCE}>source</a>; its dispute date is in 2020, so the right answer is "Needs review")</span></p>
      <h2>Or paste a letter</h2>
      <textarea rows={5} placeholder="Paste the text of the letter here. It stays in this browser." value={props.paste} onChange={(e) => props.setPaste(e.target.value)} />
      <button className="btn" disabled={!props.paste.trim()} onClick={props.openPaste}>Read the pasted letter</button>
      <h2>Or use a photo of the letter</h2>
      <p className="muted">Text recognition runs in this browser with the engine and English model served by Envelope itself. Nothing is uploaded.</p>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && props.onFile(e.target.files[0])} />
      <button className="btn ghost" onClick={() => fileRef.current?.click()}>Choose a photo</button>
      <h2>This browser</h2>
      <ul className="status">
        <li><span className={`dot ${device === "available" ? "ok" : ""}`} />
          {device === "available" && "Gemini Nano is ready on this device."}
          {device === "downloadable" && <>Gemini Nano is not downloaded yet. <button className="link" onClick={props.onDownload}>Download Gemini Nano</button> Until it is ready, fixed rules read the letter and the screen says so.</>}
          {device === "downloading" && `Gemini Nano is downloading${progress !== null ? ` (${Math.round(progress * 100)} %)` : ""}. Until it is ready, fixed rules read the letter and the screen says so.`}
          {(device === "unavailable" || device === "no-api") && "Gemini Nano is not available in this browser. Envelope needs Chrome on desktop with the Prompt API flag on; until then fixed rules read the letter and the screen says so."}
        </li>
        <li><span className={`dot ${cloudConfigured ? "ok" : ""}`} />
          {!cloudConfigured ? "The cloud explanation is not set up in this copy. Everything on this device still works." :
            `Cloud explanation set up (project ${projectId}, App Check: ${appCheckMode}, started when you approve). Nothing is sent until you approve a packet.`}
        </li>
      </ul>
    </section>
  );
}

function LetterView({ letter, hl, marks, reviewLine }: { letter: Letter; hl: number | null; marks: Marked[]; reviewLine: number | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hl) ref.current?.querySelector(`[data-n="${hl}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [hl]);
  const markLine = (text: string) => {
    const vals = marks.map((m) => m.value).filter((v) => text.includes(v)).sort((a, b) => b.length - a.length);
    if (!vals.length) return text;
    const re = new RegExp(`(${vals.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`);
    return text.split(re).map((part, i) => (vals.includes(part) ? <mark key={i} className="stays">{part}</mark> : part));
  };
  return (
    <figure style={{ margin: 0 }}>
      {letter.imageUrl && letter.imageSize && (
        <div className="imgwrap">
          <img src={letter.imageUrl} alt="The letter, as photographed" />
          {letter.lines.filter((l) => l.box && l.n === hl).map((l) => (
            <div key={l.n} className="box hl" style={{
              left: `${(l.box!.x0 / letter.imageSize!.w) * 100}%`, top: `${(l.box!.y0 / letter.imageSize!.h) * 100}%`,
              width: `${((l.box!.x1 - l.box!.x0) / letter.imageSize!.w) * 100}%`, height: `${((l.box!.y1 - l.box!.y0) / letter.imageSize!.h) * 100}%`,
            }} />
          ))}
        </div>
      )}
      <div className="letter" ref={ref}>
        {letter.lines.map((l) => (
          <div key={l.n} data-n={l.n} className={`ln ${hl === l.n ? "hl" : ""} ${reviewLine === l.n ? "review" : ""}`}>
            <span className="n">{l.n}</span><span>{markLine(l.text)}</span>
          </div>
        ))}
      </div>
      <figcaption className="muted small">{letter.title}. Line numbers are the ones the reader points at.</figcaption>
    </figure>
  );
}

function Deadline({ reviewed, today, onLine }: { reviewed: Reviewed; today: CalendarDate; onLine: (n: number) => void }) {
  const d = reviewed.deadline;
  if (d.state === "confirmed") {
    return (
      <div className="deadline">
        <div className="muted small">Printed dispute end date{d.line ? <>, <button className="link" onClick={() => onLine(d.line!)}>line {d.line}</button></> : null}</div>
        <div className="big">{usDate(d.date)}</div>
        <div>{d.windowOpen ? `${d.daysRemaining} day${d.daysRemaining === 1 ? "" : "s"} from today on this device (${usDate(today)}).` : `This date has passed on this device's calendar (${usDate(today)}).`}</div>
        <div className="muted small">Counted by plain code from the device date. Check it against the letter.</div>
      </div>
    );
  }
  return (
    <div className="deadline review">
      <div className="needs">Needs review</div>
      <div className="big" style={{ fontSize: "1.3rem" }}>{d.reason}</div>
      {d.line ? <button className="link" onClick={() => onLine(d.line!)}>See line {d.line}</button> : null}
      <div className="muted small">Envelope never guesses a deadline.</div>
    </div>
  );
}

function ExplainAndReply(p: {
  keptLocal: boolean; busy: string | null; cloudError: string | null; explanation: Explanation | null; options: ModelText | null; reviewed: Reviewed; body: string; goal: UserGoal;
  chipAnswers: Partial<Record<QuestionChip, { text: string; source: string } | { error: string }>>; ask: (c: QuestionChip) => void;
  details: LetterDetails; setDetails: (d: LetterDetails) => void; reqCount: number; showEvidence: () => void;
}) {
  const packet = JSON.parse(p.body);
  const confirmed = p.reviewed.deadline.state === "confirmed";
  const local = officialGuidance(packet, confirmed);
  const g = p.explanation?.gate;
  const showLocal = p.keptLocal || !!p.cloudError || (g && g.status !== "ok");
  return (
    <section>
      <h1>Your options, and your reply</h1>
      {p.keptLocal && <p className="warning">You kept the packet on this device. Nothing was sent. Below is the official CFPB guidance built into Envelope.</p>}
      {p.busy && <p><span className="badge cloud">In the cloud</span> {p.busy}</p>}
      {p.cloudError && <p className="error">{p.cloudError}</p>}
      <div className="grid2">
        <div>
          {g && g.status === "ok" && (
            <>
              {GROUNDED
                ? <p><span className="badge cloud">In the cloud, from six coded fields</span><FirebaseMark /> Gemini with Google Search. Each statement below names its source, found by Google Search for this answer ({g.retrievedOn}, this device's date).</p>
                : <p><span className="badge cloud">In the cloud, from six coded fields</span><FirebaseMark /> Gemini, writing only from Envelope's register of official CFPB guidance. Each statement names the entry it rests on and that entry's source.</p>}
              {g.operative.map((s, i) => (
                <div key={i} className="seg"><div><Md text={s.text} /></div>
                  <div className="src">{s.sources.filter((x) => x.approved).map((x, j) => <a key={j} href={x.uri} target="_blank" rel="noreferrer">{x.publisher ?? x.title}</a>).reduce<React.ReactNode[]>((acc, el, j) => (j ? [...acc, " · ", el] : [el]), [])}</div>
                </div>
              ))}
              {g.general.length > 0 && <details><summary>General statements without an approved source ({g.general.length})</summary>{g.general.map((s, i) => <p key={i} className="muted small"><Md text={s.text} /></p>)}</details>}
              {g.searchEntryPointHtml && <iframe title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={g.searchEntryPointHtml} style={{ width: "100%", border: 0, height: 90 }} />}
            </>
          )}
          {showLocal && (
            <>
              <h2>Official CFPB guidance (built into Envelope)</h2>
              {g && g.status !== "ok" && <p className="muted small">{GROUNDED ? "The cloud answer had no statement with a source from an approved official site, so it is not shown as guidance." : "The rules come from the official CFPB guidance built into Envelope, each with its source. Gemini in the cloud explains the reply options below, from the six coded fields."}</p>}
              {local.map((pt, i) => <div key={i} className="seg"><div>{pt.text}</div><Sources p={pt} /></div>)}
            </>
          )}
          {p.options && (
            <>
              <h2>The four reply options in plain words <span className={`badge ${p.options.inferenceSource === "on_device" ? "device" : "cloud"}`}>{p.options.inferenceSource === "on_device" ? "On this device" : "In the cloud"}</span><FirebaseMark /></h2>
              <div className="answer" style={{ whiteSpace: "pre-wrap" }}><Md text={p.options.text} /></div>
            </>
          )}
          <h2>Questions</h2>
          <div className="chips">
            {QUESTION_CHIPS.map((c) => <button key={c} className="chip" onClick={() => p.ask(c)}>{chipLabel(c)}</button>)}
          </div>
          {QUESTION_CHIPS.filter((c) => p.chipAnswers[c]).map((c) => {
            const a = p.chipAnswers[c]!;
            return (
              <div key={c} className="answer">
                <b>{chipLabel(c)}</b><br />
                {"error" in a ? <span className="error">{a.error} <br />{CHIP_LOCAL[c].text}</span> :
                  <>{a.source === "built-in" ? <span className="badge rules">Built-in CFPB text</span> : <span className={`badge ${a.source === "on_device" ? "device" : "cloud"}`}>{a.source === "on_device" ? "On this device" : "In the cloud"}</span>}{a.source !== "built-in" && <FirebaseMark />} <Md text={a.text} /></>}
              </div>
            );
          })}
          {p.reqCount > 0 && <p><button className="link" onClick={p.showEvidence}>See the exact request bodies that were sent ({p.reqCount})</button></p>}
        </div>
        <Reply goal={p.goal} reviewed={p.reviewed} details={p.details} setDetails={p.setDetails} />
      </div>
    </section>
  );
}

function Reply({ goal, reviewed, details, setDetails }: { goal: UserGoal; reviewed: Reviewed; details: LetterDetails; setDetails: (d: LetterDetails) => void }) {
  const t = TEMPLATES[goal];
  const field = (k: keyof LetterDetails, label: string, hint = "") => (
    <label>{label}<input value={details[k]} placeholder={hint} onChange={(e) => setDetails({ ...details, [k]: e.target.value })} /></label>
  );
  if (!t) {
    return (
      <div>
        <h2>Your reply</h2>
        <p className="warning">{OPTION_LOCAL[goal].text}</p>
        <Sources p={OPTION_LOCAL[goal]} />
      </div>
    );
  }
  const filled: LetterDetails = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, k === "employerLine" ? v : v.trim() || `[${LABEL[k as keyof LetterDetails]}]`])) as unknown as LetterDetails;
  const letter = assembleLetter(goal, filled);
  const d = reviewed.deadline;
  const ics = d.state === "confirmed" && d.windowOpen ? reminderIcs(`${d.date.y}-${String(d.date.m).padStart(2, "0")}-${String(d.date.d).padStart(2, "0")}`) : null;
  return (
    <div>
      <h2>Your reply, from the CFPB sample letter</h2>
      <p className="muted small">Type your own name and address. These fields stay in this browser and are never sent. No model writes a word of the letter.</p>
      <div className="form noprint">
        {field("yourName", "Your name")}
        {field("yourAddress", "Your address")}
        {field("collectorName", "Debt collector")}
        {field("collectorAddress", "Debt collector's address")}
        {field("accountReference", "Account or reference number")}
        {field("letterDate", "Date of their letter")}
        {field("debtDescription", "How they described the debt", "e.g. a medical bill from Lakeside Medical Group")}
        {goal === "HOW_TO_CONTACT_ME" && field("contactAt", "How they may contact you", "e.g. by mail at the address above only")}
        {goal === "HOW_TO_CONTACT_ME" && (
          <label className="check"><input type="checkbox" checked={details.employerLine !== ""} onChange={(e) => setDetails({ ...details, employerLine: e.target.checked ? EMPLOYER_LINE : "" })} /> My employer prohibits these communications at work</label>
        )}
      </div>
      <div className="page">{letter.text}</div>
      <p className="src">{letter.source} The CFPB notes that its sample letters are not legal advice.</p>
      <div className="noprint">
        <button className="btn" onClick={() => window.print()}>Print the letter</button>
        {ics && <a className="btn ghost" download="envelope-dispute-reminder.ics" href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}>Add a reminder to my calendar</a>}
        <p className="muted small">Sign it, keep a copy, and consider certified mail so you can show when it arrived.</p>
      </div>
    </div>
  );
}

const LABEL: Record<keyof LetterDetails, string> = {
  yourName: "Your name", yourAddress: "Your address", collectorName: "Debt collector name", collectorAddress: "Debt collector address",
  accountReference: "Account number, if you have it", today: "Date", letterDate: "date", debtDescription: "any information they gave you about the debt",
  contactAt: "Mailing address if you want to get mail, phone number and convenient times if you want to be contacted by phone", employerLine: "",
};

/** Details for the reply, filled on this device from the letter. The user's own name and address are typed by the user. */
function prefill(l: Letter, marks: Marked[]): LetterDetails {
  const head = l.lines.slice(0, 4).map((x) => x.text);
  const date = head.flatMap((t) => findDates(t))[0];
  return {
    yourName: "",
    yourAddress: "",
    collectorName: l.lines[0]?.text ?? "",
    collectorAddress: l.lines[1]?.text ?? "",
    accountReference: marks.find((m) => m.kind === "account or reference number")?.value ?? "",
    today: usDate(todayCal()),
    letterDate: date?.text ?? "",
    debtDescription: "",
    contactAt: "",
    employerLine: "",
  };
}
