import fbMark from "./assets/firebase-logomark.svg?inline";
// The landing page: the pitch in the deck's order. Composition after signal.org's first screen
// (measured 29 Nov 2026: 60px/64px headline at 800, 20px/28px subhead, one button on a tinted band,
// the product as large tilted images on the right), with Envelope's own content and images.

const REPO = "https://github.com/cvikl/envelope";
const PEW = "https://www.pew.org/en/research-and-analysis/reports/2020/05/how-debt-collectors-are-transforming-the-business-of-state-courts";
const CFPB_REPORT = "https://files.consumerfinance.gov/f/documents/cfpb_fdcpa-2025-annual-report_2025-11.pdf";

function Frame({ src, alt, w, h, className = "", eager = false }: { src: string; alt: string; w: number; h: number; className?: string; eager?: boolean }) {
  return (
    <figure className={`frame ${className}`}>
      <img src={src} alt={alt} width={w} height={h} loading={eager ? "eager" : "lazy"} decoding="async" />
    </figure>
  );
}

/** The boundary, drawn: what stays on the device and the six fields that cross it. */
function FlowDiagram() {
  const stroke = "var(--ink)";
  return (
    <svg className="flowsvg" viewBox="0 0 1100 300" role="img" aria-label="The letter is read by Gemini Nano in Chrome on the device; plain code builds six coded fields; after approval only those fields reach Gemini in the cloud.">
      <rect x="0" y="0" width="690" height="300" rx="18" fill="var(--blue-tint)" />
      <text x="24" y="38" className="svg-cap">On this device, in Chrome</text>
      <rect x="760" y="0" width="340" height="300" rx="18" fill="#eef1f5" />
      <text x="784" y="38" className="svg-cap">In the cloud, after you approve</text>
      <g transform="translate(40,80)">
        <rect width="120" height="150" rx="8" fill="#fff" stroke={stroke} strokeWidth="2" />
        {[24, 44, 64, 84, 104, 124].map((y) => <line key={y} x1="16" x2={y === 64 ? 70 : 104} y1={y} y2={y} stroke="#9aa3ad" strokeWidth="3" strokeLinecap="round" />)}
        <rect x="14" y="58" width="60" height="12" rx="3" fill="var(--stays-bg)" />
        <text x="60" y="180" textAnchor="middle" className="svg-l">The letter</text>
      </g>
      <path d="M175 155 H230" stroke={stroke} strokeWidth="2" markerEnd="url(#arr)" />
      <g transform="translate(240,95)">
        <rect width="170" height="120" rx="12" fill="#fff" stroke={stroke} strokeWidth="2" />
        <circle cx="85" cy="48" r="20" fill="none" stroke="var(--device-ink)" strokeWidth="3" />
        <path d="M75 48 l7 7 l13 -14" fill="none" stroke="var(--device-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <text x="85" y="96" textAnchor="middle" className="svg-l">Gemini Nano</text>
        <text x="85" y="165" textAnchor="middle" className="svg-s">reads, on the device</text>
      </g>
      <path d="M425 155 H480" stroke={stroke} strokeWidth="2" markerEnd="url(#arr)" />
      <g transform="translate(490,70)">
        <rect width="170" height="170" rx="12" fill="var(--ink)" />
        {["notice_type", "window_open", "days_remaining", "items_not_found", "debt_category", "user_goal"].map((k, i) => (
          <text key={k} x="16" y={30 + i * 24} className="svg-code">{k}</text>
        ))}
        <text x="85" y="200" textAnchor="middle" className="svg-s">plain code checks, six fields</text>
      </g>
      <path d="M675 155 H770" stroke={stroke} strokeWidth="2" strokeDasharray="6 6" markerEnd="url(#arr)" />
      <g transform="translate(790,95)">
        <rect width="170" height="120" rx="12" fill="#fff" stroke={stroke} strokeWidth="2" />
        <path d="M52 62 a20 20 0 0 1 22 -24 a26 26 0 0 1 48 8 a18 18 0 0 1 -2 36 h-64 a18 18 0 0 1 -4 -20 z" fill="none" stroke="var(--blue)" strokeWidth="3" />
        <text x="85" y="104" textAnchor="middle" className="svg-l">Gemini + Search</text>
        <text x="85" y="165" textAnchor="middle" className="svg-s">explains, with sources</text>
      </g>
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill={stroke} /></marker>
      </defs>
    </svg>
  );
}

export function Landing() {
  return (
    <div className="landing">
      <header className="l-nav">
        <a href="/"><img src="/logo_light.png" alt="Envelope" /></a>
        <span className="spacer" />
        <a className="navlink" href={REPO}>Code</a>
        <a className="btn" href="/app">Open the app</a>
      </header>

      <section className="l-hero">
        <div className="l-hero-copy">
          <h1>Your letter stays in this browser.</h1>
          <p>Answer a US debt collection letter. Gemini Nano reads it in Chrome; the cloud sees six coded fields you approve.</p>
          <a className="btn" href="/app">Open the app</a>
          <span className="l-built">Chrome on desktop with Gemini Nano enabled; without it, fixed rules read the letter on the device.</span>
          <span className="l-built">Built for #BuildHybridAI with Firebase AI Logic</span>
        </div>
        <div className="l-hero-art">
          <Frame eager className="tilt-a" src="/img/read-crop.png" w={595} h={580} alt="Envelope reading a letter on the device: the printed dispute date, its line, the On this device badge" />
          <Frame eager className="tilt-b" src="/img/leaves-crop.png" w={1205} h={570} alt="What leaves this browser: the letter stays on the left, six coded fields on the right" />
        </div>
      </section>

      <section className="l-sec l-problem">
        <h2>Most debt lawsuits end in a default judgment</h2>
        <p className="l-big">
          In the courts Pew studied, more than <b>70 percent</b> ended that way, and fewer than <b>1 in 10</b> defendants had a lawyer. The CFPB logged <b>207,800</b> debt collection complaints in 2024.
        </p>
        <p className="l-note">Pasting the letter into a chatbot sends its name, address and account number to a server.</p>
        <p className="l-src">Sources: <a href={CFPB_REPORT}>CFPB, FDCPA annual report 2025</a> · <a href={PEW}>Pew Charitable Trusts, 2020</a></p>
      </section>

      <section className="l-sec">
        <h2>The device reads. The cloud explains. Plain code decides.</h2>
        <div className="flowwrap"><FlowDiagram /></div>
        <p className="l-note">Plain code checks every line and date the model points at, and fills the CFPB's own sample letter on the device. No model writes a word of the reply.</p>
      </section>

      <section className="l-sec l-split">
        <div>
          <h2>Measured on 60 fictional letters</h2>
          <table className="results">
            <thead><tr><th /><th>Gemini Nano</th><th>Fixed rules</th></tr></thead>
            <tbody>
              <tr><th>Wrong dates shown as confirmed</th><td>0</td><td>0</td></tr>
              <tr><th>30-day rule recognised</th><td>12 of 12</td><td>0 of 12 (cannot)</td></tr>
              <tr><th>Wrong dates without plain-code checks</th><td>7</td><td>12</td></tr>
            </tbody>
          </table>
          <p className="l-note">Plain code is what stops varying model answers from becoming wrong dates.</p>
          <p className="l-src">Letters we wrote; the two plain-code checks were added after the first runs on these same letters, so this is not a held-out test. Every raw answer and the scoring script: <a href={`${REPO}/tree/main/docs/results`}>docs/results</a>.</p>
        </div>
        <figure className="l-figcap">
          <Frame src="/img/compare-crop.png" w={1205} h={592} alt="The Compare panel: fixed rules against Gemini Nano on the ten sample letters" />
          <figcaption className="l-src">The Compare panel in the app runs ten of these letters live, on your device.</figcaption>
        </figure>
      </section>

      <section className="l-sec l-split">
        <figure className="l-prefig">
          <pre className="l-pre">{`notice_type      VALIDATION_NOTICE
window_open      true
days_remaining   3
items_not_found  []
debt_category    MEDICAL
user_goal        DO_NOT_RECOGNISE`}</pre>
          <figcaption className="l-src">Captured from the live app on 29 Nov 2026, sample letter. Plus our fixed instructions; nothing else.</figcaption>
        </figure>
        <div>
          <h2>What actually leaves</h2>
          <p className="l-note">The request body, recorded at the network boundary before it is sent: our fixed instructions and six coded fields. No text from the letter. Compare it with Chrome DevTools, Network.</p>
        </div>
      </section>

      <section className="l-sec l-split">
        <div>
          <h2>A reply you can post</h2>
          <p className="l-note">Built from the CFPB sample letter it names, with your details typed into fields that never leave the page. Print it and send it by certified mail.</p>
        </div>
        <Frame src="/img/reply-crop.png" w={570} h={749} alt="The reply letter assembled from the CFPB sample letter" />
      </section>

      <section className="l-sec">
        <h2 className="l-fbh"><img className="fb-mark" src={fbMark} width={24} height={24} alt="Firebase" />Firebase AI Logic, one mode per task</h2>
        <table className="modes">
          <tbody>
            <tr><th>Read the letter</th><td><code>ONLY_ON_DEVICE</code>, structured output</td><td>No cloud path, ever</td></tr>
            <tr><th>Answer a fixed question</th><td><code>PREFER_ON_DEVICE</code></td><td>Fixed input, safe fallback</td></tr>
            <tr><th>Explain reply options</th><td><code>PREFER_IN_CLOUD</code></td><td>Better wording, offline fallback</td></tr>
            <tr><th>Explain rules with sources</th>{import.meta.env.VITE_GROUNDING === "false"
              ? <><td><code>ONLY_IN_CLOUD</code>, built-in CFPB register</td><td>Cites only verified official entries</td></>
              : <><td><code>ONLY_IN_CLOUD</code>, Search grounding</td><td>Needs current official sources</td></>}</tr>
          </tbody>
        </table>
        <p className="l-src">Also App Check, a Remote Config kill switch, inference-source badges. <a href={`${REPO}/tree/main/src/ai`}>src/ai</a></p>
      </section>

      <section className="l-sec l-split l-last">
        <div>
          <h2>Limits</h2>
          <p className="l-note">Not legal advice: Envelope reports what it found and never says whether a debt is owed or a notice is valid. Federal rules only. Tested in Chrome on desktop. The court stop detects common signals, not every court paper. Not reviewed by a lawyer. If the cloud cannot answer, the app says so and shows built-in CFPB guidance.</p>
        </div>
        <div>
          <h2>Team</h2>
          <p className="l-note">Timotej Cvikl, University of Ljubljana: computer science, software engineering. Bernard Liu, University of Cambridge: IP and technology governance. Jeremy Wong, advisor: security.</p>
        </div>
      </section>
      <section className="l-sec l-close"><a className="btn" href="/app">Open the app</a></section>
    </div>
  );
}
