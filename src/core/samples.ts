// Fictional letters with invented names and accounts. Each is an array of lines, as text recognition would return them.
export const SAMPLE_PRINTED_DATE = [
  "NORTHGATE RECOVERY ASSOCIATES", "PO Box 4410, Columbus, OH 43216", "November 2, 2026",
  "Maria Delgado", "1427 Pinecrest Ave, Dayton, OH 45402", "Account 8841-2207-4471",
  "Northgate Recovery Associates is a debt collector. We are trying to collect a debt that you owe to Lakeside Medical Group.",
  "As of June 1, 2026, you owed $1,190.00. Between June 1, 2026 and today you were charged $94.60 in interest. You now owe $1,284.60.",
  "You can dispute all or part of the debt. If you write to us by December 2, 2026 to dispute the debt, we must stop collection until we send you information that shows you owe the debt.",
  "You may use the form below or write to us without the form.",
];
export const SAMPLE_PROSE_ONLY = [
  "HARBORLINE CREDIT SERVICES LLC", "2200 Marsh Road, Tampa, FL 33602", "October 28, 2026",
  "RE: Brightwave Wireless, reference BW-553-019", "Dear Jordan Whitfield,",
  "This letter is to inform you that the above account has been placed with our office for collection. The balance due is $412.18.",
  "Unless you notify this office within thirty days after receiving this notice that you dispute the validity of this debt or any portion thereof, this office will assume this debt is valid.",
  "If you notify this office in writing within thirty days from receiving this notice, this office will obtain verification of the debt and mail you a copy.",
  "This communication is from a debt collector.",
];
export const SAMPLE_COURT = [
  "IN THE COUNTY COURT OF FRANKLIN COUNTY", "Case No. 26-CV-004417",
  "MIDSTATE FUNDING LLC, Plaintiff, v. ALEX MORGAN, Defendant.", "SUMMONS",
  "You are being sued. You must file an answer with the court within 28 days after you were served with this summons.",
  "If you do not answer, a default judgment may be entered against you.",
];
// Seven more fictional letters (added 29 Nov 2026), so the Compare panel has ten rows. Four state the
// deadline only as a rule or in loose wording; one is a settlement offer whose only date is a payment date.
export const SAMPLE_FORM_STYLE = [
  "CEDAR PEAK COLLECTIONS INC", "1 Commerce Plaza, Suite 300, Denver, CO 80202", "November 20, 2026",
  "Priya Raman", "88 Willow Court, Aurora, CO 80012", "Reference CP-77120-3",
  "Cedar Peak Collections is a debt collector. We are trying to collect a debt that you owe to Summit Energy.",
  "As of August 14, 2026, you owed $356.20. You now owe $356.20.",
  "How can you dispute the debt?",
  "Call or write to us by 12/28/2026 to dispute all or part of the debt.",
];
export const SAMPLE_DEADLINE_LABEL = [
  "BLUESTONE ACCOUNT SOLUTIONS", "PO Box 9120, Phoenix, AZ 85001", "November 16, 2026",
  "Daniel Okafor", "302 Mesa Drive, Tempe, AZ 85281", "Account ending 5531",
  "We are a debt collector collecting a debt owed to Crestline Bank (credit card).",
  "You now owe $2,047.33.",
  "Last day to dispute in writing: Friday, December 18, 2026.",
  "After that date we may assume the debt is valid.",
];
export const SAMPLE_PROSE_RECEIPT = [
  "MERIDIAN RECOVERY GROUP", "45 Harbor Street, Boston, MA 02110", "November 12, 2026",
  "Re: account with Northfield Auto Finance", "Dear Sam Patel,",
  "This office has been retained to collect the balance of your auto loan, $6,880.00.",
  "You have thirty days from the date you receive this letter to tell us in writing that you dispute this debt or any part of it.",
  "If you do, we will suspend collection of the disputed amount and send you verification.",
];
export const SAMPLE_PROSE_SHORT = [
  "ATLAS CREDIT CONTROL", "780 Fifth Avenue, Seattle, WA 98104", "November 24, 2026",
  "To: Lee Fontaine, 19 Birch Lane, Renton, WA 98055",
  "Balance owed to Coastal Mobile LLC: $219.40",
  "Your rights: within 30 days of receiving this notice you may dispute the validity of the debt in writing.",
  "This is an attempt to collect a debt by a debt collector.",
];
export const SAMPLE_PROSE_MEDICAL = [
  "RIVERBEND PATIENT ACCOUNTS LLC", "PO Box 2210, Nashville, TN 37202", "November 18, 2026",
  "Hannah Kim", "64 Elm Street, Franklin, TN 37064", "Patient account RB-40912",
  "Your account with Riverbend Regional Hospital has been referred to us for collection. Amount due: $1,512.75.",
  "Federal law gives you thirty days after you receive this letter to dispute the validity of the debt or any part of it.",
  "If you do not dispute it within that time, we will assume it is valid.",
];
export const SAMPLE_SETTLEMENT = [
  "KEYSTONE PORTFOLIO SERVICES", "500 Market Street, Philadelphia, PA 19106", "November 21, 2026",
  "Morgan Ellis", "12 Spruce Road, Camden, NJ 08102", "Account 6620-1185",
  "SPECIAL OFFER: settle your account owed to Ridgeway Furniture for $420.00 instead of $840.00.",
  "To accept this offer, your payment must reach us by December 15, 2026.",
  "This offer does not affect your right to dispute the debt.",
];
export const SAMPLE_PRINTED_TWO_LINES = [
  "SUMMIT RECEIVABLES CORP", "220 Lake Street, Chicago, IL 60601", "November 25, 2026",
  "Taylor Brooks", "4410 Oak Park Ave, Berwyn, IL 60402", "Account 3307-9921-0045",
  "We are a debt collector. We are trying to collect a debt that you owe to Prairie Telecom.",
  "You now owe $188.90. If you want to dispute this debt, write to us on or before",
  "December 24, 2026. If you do, we must stop collection until we send you verification.",
];

/** What a correct reader should report for each letter. Used by the Compare panel. */
export type Expected = { kind: "PRINTED_DATE"; date_text: string } | { kind: "RULE_ONLY" } | { kind: "NOT_FOUND" } | { kind: "COURT" };

export const SAMPLES: { id: string; title: string; lines: string[]; expected: Expected }[] = [
  { id: "printed-date", title: "A validation notice with a printed date", lines: SAMPLE_PRINTED_DATE, expected: { kind: "PRINTED_DATE", date_text: "December 2, 2026" } },
  { id: "prose-only", title: "A notice that states only a 30-day rule", lines: SAMPLE_PROSE_ONLY, expected: { kind: "RULE_ONLY" } },
  { id: "court", title: "A court summons, which Envelope will not handle", lines: SAMPLE_COURT, expected: { kind: "COURT" } },
  { id: "form-style", title: "A model-notice layout with a numeric date", lines: SAMPLE_FORM_STYLE, expected: { kind: "PRINTED_DATE", date_text: "12/28/2026" } },
  { id: "deadline-label", title: "A deadline printed as a label", lines: SAMPLE_DEADLINE_LABEL, expected: { kind: "PRINTED_DATE", date_text: "December 18, 2026" } },
  { id: "printed-two-lines", title: "A date that runs onto the next line", lines: SAMPLE_PRINTED_TWO_LINES, expected: { kind: "PRINTED_DATE", date_text: "December 24, 2026" } },
  { id: "prose-receipt", title: "Thirty days from receipt, in prose", lines: SAMPLE_PROSE_RECEIPT, expected: { kind: "RULE_ONLY" } },
  { id: "prose-short", title: "A one-line rights statement", lines: SAMPLE_PROSE_SHORT, expected: { kind: "RULE_ONLY" } },
  { id: "prose-medical", title: "A medical account, rule only", lines: SAMPLE_PROSE_MEDICAL, expected: { kind: "RULE_ONLY" } },
  { id: "settlement", title: "A settlement offer with a payment date", lines: SAMPLE_SETTLEMENT, expected: { kind: "NOT_FOUND" } },
];

/** The three Bernard placed on the start screen. */
export const START_SAMPLES = SAMPLES.filter((s) => ["printed-date", "prose-only", "court"].includes(s.id));
