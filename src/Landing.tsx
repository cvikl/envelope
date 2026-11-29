// The landing page: the pitch in the deck's order, one object and one line per section.
// The product lives on its own page (/app).

const REPO = "https://github.com/cvikl/envelope";

export function Landing() {
  return (
    <div className="landing">
      <header className="top">
        <img src="/logo_light.png" alt="Envelope" />
        <span className="spacer" />
        <a className="link" href={REPO}>Code</a>
        <a className="btn" href="/app">Open the app</a>
      </header>

      <section className="l-hero">
        <div>
          <h1>Your letter stays in this browser. Five codes go to the cloud.</h1>
          <p className="lead">Answer a US debt collection letter. Gemini Nano reads it in Chrome; the cloud sees only six coded fields you approve.</p>
          <a className="btn" href="/app">Open the app</a>
          <p className="muted small">Built for #BuildHybridAI with Firebase AI Logic. Chrome on desktop.</p>
        </div>
        <img className="shot" src="/img/what-leaves.png" alt="The What leaves this browser screen: the letter on the left, the six coded fields on the right" />
      </section>

      <section className="l-band">
        <h2>A 30-day clock most people never answer</h2>
        <div className="figs">
          <div><b>207,800</b><span>debt collection complaints to the CFPB in 2024</span><a href="https://files.consumerfinance.gov/f/documents/cfpb_fdcpa-2025-annual-report_2025-11.pdf">CFPB, FDCPA annual report 2025</a></div>
          <div><b>70%+</b><span>of debt lawsuits in the courts studied end in a default judgment</span><a href="https://www.pew.org/en/research-and-analysis/reports/2020/05/how-debt-collectors-are-transforming-the-business-of-state-courts">Pew Charitable Trusts, 2020</a></div>
          <div><b>&lt;10%</b><span>of defendants in those cases have a lawyer</span><a href="https://www.pew.org/en/research-and-analysis/reports/2020/05/how-debt-collectors-are-transforming-the-business-of-state-courts">Pew Charitable Trusts, 2020</a></div>
        </div>
        <p className="lead">The letter carries a name, an address, an account number and an amount. Pasting it into a cloud chatbot sends all of it to a server.</p>
      </section>

      <section className="l-band">
        <h2>The device reads. The cloud explains. Plain code decides.</h2>
        <ol className="flow">
          <li><b>Read</b><span>Gemini Nano turns the letter into a typed record, each fact pointing at a line.</span><code>ONLY_ON_DEVICE</code></li>
          <li><b>Check</b><span>Plain code checks every line and date and builds a packet with no text field.</span><code>plain code</code></li>
          <li><b>Explain</b><span>After you approve, Gemini explains your options from CFPB sources.</span><code>ONLY_IN_CLOUD + Search</code></li>
          <li><b>Reply</b><span>Plain code fills the CFPB's own sample letter. No model writes a word.</span><code>plain code</code></li>
        </ol>
      </section>

      <section className="l-band">
        <h2>Measured on 60 letters</h2>
        <div className="figs two">
          <div><b>0</b><span>wrong deadlines confirmed, by Gemini Nano or by fixed rules, once plain code checks every date (without the checks: 7 and 12)</span></div>
          <div><b>12 of 12</b><span>letters that state only a 30-day rule recognised by Gemini Nano, with the line; fixed rules: 0</span></div>
        </div>
        <p className="muted small">Fictional letters written by us; raw answers and the scoring script are in the repository (<a href={`${REPO}/tree/main/docs/results`}>docs/results</a>).</p>
      </section>

      <section className="l-band l-proof">
        <div>
          <h2>What actually leaves</h2>
          <p>The real request body, recorded at the network boundary on 29 Nov 2026: our fixed instructions and these six fields, nothing from the letter.</p>
          <pre>{`{"notice_type":"VALIDATION_NOTICE",
 "window_open":true,
 "days_remaining":3,
 "items_not_found":["ITEMIZATION_DATE"],
 "debt_category":"MEDICAL",
 "user_goal":"DO_NOT_RECOGNISE"}`}</pre>
        </div>
        <img className="shot" src="/img/explain-cloud.png" alt="The grounded explanation with CFPB sources and the In the cloud badge" />
      </section>

      <section className="l-band">
        <h2>Built with Firebase AI Logic</h2>
        <table className="modes">
          <tbody>
            <tr><td>Read the letter into a typed record</td><td><code>ONLY_ON_DEVICE</code>, structured output</td><td>The raw letter must never have a cloud path</td></tr>
            <tr><td>Answer a fixed question chip</td><td><code>PREFER_ON_DEVICE</code></td><td>Input is the packet and a fixed question, so the fallback is safe</td></tr>
            <tr><td>Explain the four reply options</td><td><code>PREFER_IN_CLOUD</code></td><td>Better wording in the cloud; offline it falls back to the device</td></tr>
            <tr><td>Explain the rules with sources</td><td><code>ONLY_IN_CLOUD</code>, Search grounding</td><td>Needs current official sources; receives only the approved packet</td></tr>
          </tbody>
        </table>
        <p className="muted small">Also: App Check (reCAPTCHA Enterprise), Remote Config that can only switch the cloud off, the SDK's inference-source report behind every badge. <a href={`${REPO}/tree/main/src/ai`}>src/ai</a></p>
      </section>

      <section className="l-band">
        <h2>Limits</h2>
        <p>Not legal advice: Envelope reports what it found and never says whether a debt is owed or a notice is valid. Federal rules only. Tested in Chrome on desktop. The court stop detects common signals, not every court paper. Not reviewed by a lawyer.</p>
        <h2>Team</h2>
        <p>Timotej Cvikl, University of Ljubljana: computer science, software engineering. Bernard Liu, University of Cambridge: IP and technology governance. Jeremy Wong, advisor: security.</p>
        <a className="btn" href="/app">Open the app</a>
      </section>
    </div>
  );
}
