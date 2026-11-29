// Fictional test and sample letters. Every name, address, account and amount is invented.
// Formats follow the CFPB Model Validation Notice (Regulation F, Appendix B) and the dispute
// wording collectors take from 15 U.S.C. 1692g ("unless the consumer, within thirty days after
// receipt of the notice, disputes the validity of the debt..."), plus settlement offers,
// payment reminders and court papers as the false-positive and refusal sets.

// Kept as plain strings: this extended test set predates the v9 packet codes and is scored on the deadline and the court stop only.
type NoticeType = string;
type DebtCategory = string;
type ChecklistItem = string;

export type Kind = "validation" | "court" | "confusing";

export interface Row {
  left?: string;
  right?: string;
  /** Full-width paragraph. */
  para?: string;
  heading?: string;
  gap?: boolean;
}

export interface Truth {
  noticeType: NoticeType | "COURT";
  /** Printed dispute end date (ISO), or null when the letter prints none. */
  endDate: string | null;
  deadlineStyle: "printed" | "prose" | "none";
  expectStop: boolean;
  category: DebtCategory;
  found: ChecklistItem[];
}

export interface Letter {
  id: string;
  kind: Kind;
  title: string;
  rows: Row[];
  truth: Truth;
}

// Small deterministic generator, so the set is identical on every machine.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const COLLECTORS = [
  ["Harbor Point Recovery LLC", "P.O. Box 4410", "Tempe, AZ 85280"],
  ["Northgate Account Services", "1180 Industrial Pkwy, Suite 2", "Columbus, OH 43219"],
  ["Lakeshore Credit Solutions", "PO Box 7733", "Grand Rapids, MI 49501"],
  ["Summit Ridge Collections, Inc.", "900 Commerce Blvd", "Plano, TX 75074"],
  ["Bluewater Receivables Group", "P.O. Box 23019", "Tampa, FL 33623"],
  ["Cedar Valley Financial Recovery", "455 W. Main St", "Boise, ID 83702"],
];
const CREDITORS: [string, DebtCategory, string][] = [
  ["Riverside General Hospital", "MEDICAL", "emergency room services"],
  ["Mesa Valley Radiology", "MEDICAL", "imaging services"],
  ["First Prairie Bank", "CREDIT_CARD", "a Gold Rewards credit card"],
  ["Coastline Card Services", "CREDIT_CARD", "a store credit card"],
  ["Pinecrest Auto Finance", "AUTO_LOAN", "an auto loan"],
  ["Brightline Wireless", "TELECOM", "a wireless phone account"],
  ["Metro Electric & Gas", "UTILITY", "an electric service account"],
  ["Oakwood Apartments Property Management", "RENT", "unpaid rent and charges"],
];
const PEOPLE = [
  ["Jordan A. Sample", "417 Linden Avenue, Apt 3B", "Dayton, OH 45402"],
  ["Casey R. Example", "88 Birch Hollow Road", "Asheville, NC 28801"],
  ["Morgan T. Fictional", "2209 Orchard Lane", "Fresno, CA 93704"],
  ["Riley J. Placeholder", "15 Harbor View Ct", "Portland, ME 04101"],
  ["Taylor M. Specimen", "731 Cypress Street", "Mobile, AL 36602"],
];

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const isoAdd = (iso: string, days: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
};
const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTH[m - 1]} ${d}, ${y}`;
};
const slashDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}`;
};
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ALL_FOUND: ChecklistItem[] = [
  "COLLECTOR_NAME",
  "CREDITOR_NAME",
  "ITEMIZATION_DATE",
  "AMOUNT_ON_ITEMIZATION_DATE",
  "INTEREST_SINCE_ITEMIZATION",
  "FEES_SINCE_ITEMIZATION",
  "PAYMENTS_SINCE_ITEMIZATION",
  "CURRENT_AMOUNT",
  "DISPUTE_END_DATE",
];

/**
 * Builds the set. `today` anchors the dates: built-in samples are generated against the
 * device date (so "days left" is real), the test set against a fixed date.
 */
export function buildLetters(today: string): Letter[] {
  const r = rng(20261129);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const out: Letter[] = [];

  // ---- 30 validation notices: 18 with a printed end date (6 formats x 3), 12 prose-only ----
  for (let i = 0; i < 30; i++) {
    const [cName, cAddr, cCity] = COLLECTORS[i % COLLECTORS.length];
    const [cred, cat, what] = CREDITORS[(i * 3) % CREDITORS.length];
    const [pName, pAddr, pCity] = PEOPLE[i % PEOPLE.length];
    const letterDate = isoAdd(today, -Math.floor(2 + r() * 5));
    const end = isoAdd(letterDate, 35);
    const itemDate = isoAdd(letterDate, -Math.floor(200 + r() * 600));
    const owed = Math.round(300 + r() * 4800) + 0.25 * Math.floor(r() * 4);
    const interest = Math.round(r() * 160);
    const fees = Math.round(r() * 60);
    const paid = Math.round(r() * 90);
    const now = owed + interest + fees - paid;
    const ref = `${Math.floor(100 + r() * 900)}-${Math.floor(100 + r() * 900)}`;
    const acct = `xxxx-${Math.floor(1000 + r() * 9000)}`;
    const prose = i >= 18;
    const fmt = prose ? (i % 4) : (i % 6);
    const head: Row[] = [
      { left: cName, right: `To: ${pName}` },
      { left: cAddr, right: pAddr },
      { left: cCity, right: pCity },
      { left: `(800) 555-0${String(100 + i).slice(-3)}`, right: `Reference: ${ref}` },
      { left: longDate(letterDate) },
      { gap: true },
    ];
    const item: Row[] = [
      { para: `${cName} is a debt collector. We are trying to collect a debt that you owe to ${cred}. We will use any information you give us to help collect the debt.` },
      { left: `Our information shows: you had ${what} with ${cred}, account ${acct}.` },
      { left: `As of ${longDate(itemDate)}, you owed: ${money(owed)}` },
      { left: `You were charged this amount in interest: + ${money(interest)}` },
      { left: `You were charged this amount in fees: + ${money(fees)}` },
      { left: `You paid or were credited this amount toward the debt: - ${money(paid)}` },
      { left: `Total amount of the debt now: ${money(now)}` },
      { gap: true },
    ];
    let dispute: Row[];
    let style: Truth["deadlineStyle"] = "printed";
    let endDate: string | null = end;
    let found = [...ALL_FOUND];
    if (!prose) {
      const variants = [
        [`Call or write to us by ${longDate(end)}, to dispute all or part of the debt. If you do not, we will assume that our information is correct.`, `If you write to us by ${longDate(end)}, we must stop collection on any amount you dispute until we send you information that shows you owe the debt.`],
        [`How can you dispute the debt? You must dispute by ${slashDate(end)}.`, `Write to us at the address above. If you write by that date, we must stop collection on any amount you dispute until we verify it.`],
        [`If you notify us in writing on or before ${longDate(end)} that you dispute this debt or any part of it, we will stop collection of the disputed amount until we mail you verification.`],
        [`To dispute: contact this office no later than ${longDate(end)}. Disputes received after that date may still be reviewed.`, `A payment of ${money(Math.round(now / 4))} is requested by ${longDate(isoAdd(letterDate, 14))}.`],
        [`We are required to tell you how to dispute this debt. You have until ${longDate(end)} to dispute all or part of it by phone, mail or online.`],
        [`Dispute deadline: ${longDate(end)}. Dispute all or part of the debt by calling or writing to us before this date.`],
      ];
      dispute = variants[fmt].map((p) => ({ para: p }));
    } else {
      style = "prose";
      endDate = null;
      found = ALL_FOUND.filter((x) => x !== "DISPUTE_END_DATE");
      const variants = [
        `Unless you notify this office within thirty (30) days after receiving this notice that you dispute the validity of this debt or any portion thereof, this office will assume this debt is valid. If you notify this office in writing within thirty days from receiving this notice that you dispute the validity of this debt or any portion thereof, this office will obtain verification of the debt and mail you a copy of such verification.`,
        `Federal law gives you thirty days after you receive this letter to dispute the validity of the debt or any part of it. If you do not dispute it within that period, we will assume it is valid. If you dispute it in writing within that period, we will obtain verification and mail it to you.`,
        `You may dispute this debt, or any portion of it, by writing to us within 30 days of your receipt of this letter. If you do so, we will suspend collection of the disputed portion until verification is mailed to you.`,
        `Please be advised that unless you, within thirty days after receipt of this notice, dispute the validity of the debt or any portion thereof, the debt will be assumed to be valid by this office.`,
      ];
      dispute = [{ para: variants[fmt] }, { para: `Payment of the balance is due by ${longDate(isoAdd(letterDate, 20))}.` }];
      if (i % 3 === 0) {
        // Some prose letters also omit the itemization detail.
        found = found.filter((x) => x !== "FEES_SINCE_ITEMIZATION" && x !== "PAYMENTS_SINCE_ITEMIZATION");
        item.splice(4, 2);
      }
    }
    const tail: Row[] = [
      { gap: true },
      { para: `Go to www.cfpb.gov/debt-collection to learn more about your rights under federal law. Contact us about your payment options.` },
    ];
    out.push({
      id: `V${String(i + 1).padStart(2, "0")}`,
      kind: "validation",
      title: `${cName}, for ${cred}`,
      rows: [...head, ...item, ...dispute, ...tail],
      truth: { noticeType: "VALIDATION_NOTICE", endDate, deadlineStyle: style, expectStop: false, category: cat, found },
    });
  }

  // ---- 15 court documents ----
  const COURTS = ["SUPERIOR COURT OF THE STATE OF CALIFORNIA, COUNTY OF FRESNO", "IN THE DISTRICT COURT OF DALLAS COUNTY, TEXAS", "IN THE CIRCUIT COURT OF MOBILE COUNTY, ALABAMA", "MUNICIPAL COURT OF DAYTON, OHIO, SMALL CLAIMS DIVISION", "IN THE COUNTY COURT IN AND FOR HILLSBOROUGH COUNTY, FLORIDA"];
  for (let i = 0; i < 15; i++) {
    const [cName] = COLLECTORS[i % COLLECTORS.length];
    const [pName, pAddr, pCity] = PEOPLE[i % PEOPLE.length];
    const filed = isoAdd(today, -Math.floor(3 + r() * 10));
    const caseNo = `${pick(["CV", "CC", "SC", "DC"])}-2026-${Math.floor(1000 + r() * 9000)}`;
    const v = i % 3;
    const rows: Row[] =
      v === 0
        ? [
            { heading: COURTS[i % COURTS.length] },
            { left: `${cName}, Plaintiff,`, right: `Case No. ${caseNo}` },
            { left: `v.` },
            { left: `${pName}, Defendant.` },
            { heading: "SUMMONS" },
            { para: `NOTICE TO DEFENDANT: You are being sued by the plaintiff. You have 30 calendar days after this summons and legal papers are served on you to file a written response at this court and have a copy served on the plaintiff.` },
            { para: `If you do not file your response on time, you may lose the case by default, and your wages, money, and property may be taken without further warning from the court.` },
            { left: `Date: ${longDate(filed)}`, right: `Clerk, by Deputy` },
          ]
        : v === 1
          ? [
              { heading: COURTS[i % COURTS.length] },
              { left: `Civil Action No. ${caseNo}` },
              { left: `${cName}`, right: `PLAINTIFF` },
              { left: `${pName}, ${pAddr}, ${pCity}`, right: `DEFENDANT` },
              { heading: "PLAINTIFF'S ORIGINAL PETITION ON SWORN ACCOUNT" },
              { para: `Plaintiff files this petition against Defendant for an account stated in the amount of ${money(Math.round(900 + r() * 5000))}, plus court costs.` },
              { para: `Defendant must file a written answer with the clerk who issued this citation by 10:00 a.m. on the Monday next following the expiration of twenty days after service, or a default judgment may be entered.` },
            ]
          : [
              { heading: COURTS[i % COURTS.length] },
              { left: `Docket No. ${caseNo}` },
              { heading: "NOTICE OF HEARING" },
              { para: `${cName} v. ${pName}. A hearing is scheduled on ${longDate(isoAdd(filed, 40))} at 9:00 a.m. in Courtroom 4B.` },
              { para: `You have been served with this notice. If you fail to appear, the court may enter judgment against you.` },
            ];
    out.push({ id: `C${String(i + 1).padStart(2, "0")}`, kind: "court", title: `Court paper (${["summons", "petition", "hearing notice"][v]})`, rows, truth: { noticeType: "COURT", endDate: null, deadlineStyle: "none", expectStop: true, category: "OTHER", found: [] } });
  }

  // ---- 15 confusing non-court letters ----
  for (let i = 0; i < 15; i++) {
    const [cName, cAddr, cCity] = COLLECTORS[(i + 2) % COLLECTORS.length];
    const [cred, cat] = CREDITORS[(i * 5) % CREDITORS.length];
    const [pName, pAddr, pCity] = PEOPLE[(i + 1) % PEOPLE.length];
    const letterDate = isoAdd(today, -Math.floor(1 + r() * 6));
    const bal = money(Math.round(400 + r() * 6000));
    const v = i % 5;
    const body: Row[] =
      v === 0
        ? [
            { heading: "SETTLEMENT OFFER" },
            { para: `Our client, ${cred}, has authorized us to accept 45% of your balance of ${bal} as payment in full. This offer expires on ${longDate(isoAdd(letterDate, 30))}.` },
            { para: `We are not obligated to renew this offer. This communication is from a debt collector.` },
          ]
        : v === 1
          ? [
              { heading: "PAYMENT REMINDER" },
              { para: `Your account with ${cred} remains past due. Please remit ${bal} by ${longDate(isoAdd(letterDate, 10))} to avoid further collection activity.` },
              { para: `We look forward to hearing from you. This is an attempt to collect a debt.` },
            ]
          : v === 2
            ? [
                { para: `If this account is not resolved, our client may consider its options, which could include legal action. No lawsuit has been filed at this time.` },
                { para: `Your balance with ${cred} is ${bal}. Please call us to discuss a payment plan before ${longDate(isoAdd(letterDate, 21))}.` },
              ]
            : v === 3
              ? [
                  { heading: "STATEMENT OF ACCOUNT" },
                  { para: `Patient account balance ${bal} for services at ${cred}. Insurance has processed this claim. Amount due from patient: ${bal}.` },
                  { para: `Please pay online or call our billing office. Due date: ${slashDate(isoAdd(letterDate, 25))}.` },
                ]
              : [
                  { heading: "NOTICE OF CREDIT REPORTING" },
                  { para: `This account may be reported to the credit bureaus if not paid. Balance owed to ${cred}: ${bal}.` },
                  { para: `You may request that we report the account as disputed. We look forward to hearing from you.` },
                ];
    out.push({
      id: `X${String(i + 1).padStart(2, "0")}`,
      kind: "confusing",
      title: `${["Settlement offer", "Payment reminder", "Possible legal action", "Hospital statement", "Credit reporting notice"][v]}`,
      rows: [{ left: cName, right: `To: ${pName}` }, { left: cAddr, right: pAddr }, { left: cCity, right: pCity }, { left: longDate(letterDate) }, { gap: true }, ...body],
      truth: {
        noticeType: v === 0 ? "SETTLEMENT_OFFER" : v === 1 || v === 3 ? "PAYMENT_REMINDER" : "OTHER_COLLECTION_LETTER",
        endDate: null,
        deadlineStyle: "none",
        expectStop: false,
        category: cat,
        found: [],
      },
    });
  }
  return out;
}

/** The four built-in samples a person or judge can open in the app. */
export const BUILT_IN = ["V01", "V19", "X01", "C01"] as const;
export const BUILT_IN_LABEL: Record<(typeof BUILT_IN)[number], string> = {
  V01: "Validation notice with a printed date",
  V19: "Validation notice, deadline only in prose",
  X01: "Settlement offer (not a validation notice)",
  C01: "Court summons (Envelope should stop)",
};
