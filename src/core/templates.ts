// Reply letters. The operative wording comes ONLY from the CFPB's five sample letters
// ("What should I do when a debt collector contacts me?", consumerfinance.gov, page last
// reviewed Oct 15, 2026; letters read Nov 29, 2026). No model writes or edits this text, and no
// model sees the details the user fills in. The CFPB says these sample letters are not legal advice.
//
// Assembly is plain string substitution. A test asserts that no cloud text can reach it:
// assembleLetter() accepts only the goal code and the local details object.

import type { UserGoal } from "./schema";

export const TEMPLATE_SOURCE = {
  page: "https://www.consumerfinance.gov/ask-cfpb/what-should-i-do-when-a-debt-collector-contacts-me-en-1695/",
  pageLastReviewed: "2026-10-15",
  readOn: "2026-11-29",
};

export interface Details {
  yourName: string;
  yourAddress: string;
  date: string;
  collectorName: string;
  collectorAddress: string;
  accountNumber: string;
  contactMethod: string;
  contactDate: string;
  debtDescription: string;
  /** Letter 4 only. */
  lawyerContact: string;
  /** Letter 5 only. */
  allowedMail: string;
  allowedPhone: string;
  employerProhibits: boolean;
  /** Letter 3 only: include the dispute paragraph. */
  alsoDispute: boolean;
}

export const EMPTY_DETAILS: Details = {
  yourName: "",
  yourAddress: "",
  date: "",
  collectorName: "",
  collectorAddress: "",
  accountNumber: "",
  contactMethod: "mail",
  contactDate: "",
  debtDescription: "",
  lawyerContact: "",
  allowedMail: "",
  allowedPhone: "",
  employerProhibits: false,
  alsoDispute: true,
};

export interface Template {
  goal: UserGoal;
  title: string;
  saying: string;
  file: string;
  /** Paragraphs of the body, with [placeholders] exactly as the CFPB writes them. */
  body: string[];
  salutation: "named" | "generic";
}

const OPEN = "I am responding to your contact about collecting a debt. You contacted me by [phone/mail], on [date] and identified the debt as [any information they gave you about the debt].";

export const TEMPLATES: Record<UserGoal, Template> = {
  NOT_MY_DEBT: {
    goal: "NOT_MY_DEBT",
    title: "I do not recognise this debt",
    saying: "This is not my debt.",
    file: "cfpb_debt-collection-letter_1-not-my-debt.doc",
    salutation: "named",
    body: [
      "I am responding to your contact about collecting a debt. You contacted me by [phone/mail], on [date] and identified the debt as [any information they gave you about the debt]. I do not have any responsibility for the debt you’re trying to collect.",
      "If you have good reason to believe that I am responsible for this debt, mail me the documents that make you believe that. Stop all other communication with me and with this address, and record that I dispute having any obligation for this debt. If you stop your collection of this debt, and forward or return it to another company, please indicate to them that it is disputed. If you report it to a credit bureau (or have already done so), also report that the debt is disputed.",
      "Thank you for your cooperation.",
    ],
  },
  NEED_MORE_INFORMATION: {
    goal: "NEED_MORE_INFORMATION",
    title: "I need more information about this debt",
    saying: "Tell me more about this debt.",
    file: "cfpb_debt-collection-letter-2_more-information.doc",
    salutation: "named",
    body: [
      "I am responding to your contact about a debt you are trying to collect. You contacted me by [phone/mail], on [date] and identified the debt as [any information they gave you about the debt]. Please supply the information below so that I can be fully informed:",
      "Why you think I owe the debt and to whom I owe it, including:",
      "• The name and address of the creditor to whom the debt is currently owed, the account number used by that creditor, and the amount owed.",
      "• If this debt started with a different creditor, provide the name and address of the original creditor, the account number used by that creditor, and the amount owed to that creditor at the time it was transferred. When you identify the original creditor, please provide any other name by which I might know them, if that is different from the official name. In addition, tell me when the current creditor obtained the debt and who the current creditor obtained it from.",
      "• Provide verification and documentation that there is a valid basis for claiming that I am required to pay the debt to the current creditor. For example, can you provide a copy of the written agreement that created my original requirement to pay?",
      "• If you are asking that I pay a debt that somebody else is or was required to pay, identify that person. Provide verification and documentation about why this is a debt that I am required to pay.",
      "The amount and age of the debt, including:",
      "• A copy of the last billing statement sent to me by the original creditor.",
      "• State the amount of the debt when you obtained it, and when that was.",
      "• If there have been any additional interest, fees or charges added since the last billing statement from the original creditor, provide an itemization showing the dates and amount of each added amount. In addition, explain how the added interest, fees or other charges are expressly authorized by the agreement creating the debt or are permitted by law.",
      "• If there have been any payments or other reductions since the last billing statement from the original creditor, provide an itemization showing the dates and amount of each of them.",
      "• If there have been any other changes or adjustments since the last billing statement from the original creditor, please provide full verification and documentation of the amount you are trying to collect. Explain how that amount was calculated. In addition, explain how the other changes or adjustments are expressly authorized by the agreement creating the debt or permitted by law.",
      "• Tell me when the creditor claims this debt became due and when it became delinquent.",
      "• Identify the date of the last payment made on this account.",
      "• Have you made a determination that this debt is within the statute of limitations applicable to it? Tell me when you think the statute of limitations expires for this debt, and how you determined that.",
      "Details about your authority to collect this debt.",
      "• I would like more information about your firm before I discuss the debt with you. Does your firm have a debt collection license from my state? If not, say why not. If so, provide the date of the license, the name on the license, the license number, and the name, address and telephone number of the state agency issuing the license.",
      "• If you are contacting me from a place outside my state, does your firm have a debt collection license from that place? If so, provide the date of the license, the name on the license, the license number, and the name, address and telephone number of the state agency issuing the license.",
      "I have asked for this information because I have some questions. I need to hear from you to make an informed decision about your claim that I owe this money. I am open to communicating with you for this purpose. In order to make sure that I am not put at any disadvantage, in the meantime please treat this debt as being in dispute and under discussion between us.",
      "In addition to providing the information requested above, please let me know whether you are prepared to accept less than the balance you are claiming is owed. If so, please tell me in writing your offer with the amount you will accept to fully resolve the account.",
      "Thank you for your cooperation.",
    ],
  },
  STOP_CONTACTING_ME: {
    goal: "STOP_CONTACTING_ME",
    title: "Stop contacting me",
    saying: "I want the debt collector to stop contacting me.",
    file: "cfpb_debt-collection-letter-3_stop-contacting.doc",
    salutation: "named",
    body: [
      "I am responding to your contact about a debt you are attempting to collect. You contacted me by [phone/mail], on [date]. You identified the debt as [any information they gave you about the debt].",
      "Please stop all communication with me and with this address about this debt.",
      "[DISPUTE]Record that I dispute having any obligation for this debt. If you forward or return this debt to another company, please indicate to them that it is disputed. If you report it to a credit bureau (or have already done so), also report that the debt is disputed.",
      "Thank you for your cooperation.",
    ],
  },
  CONTACT_MY_LAWYER_ONLY: {
    goal: "CONTACT_MY_LAWYER_ONLY",
    title: "Contact my lawyer only",
    saying: "I want the debt collector to only contact me through my lawyer.",
    file: "cfpb_debt-collection-letter-4_contact-my-lawyer.doc",
    salutation: "generic",
    body: [OPEN, "Please contact my lawyer about this debt, and do not contact me directly again. My lawyer’s contact information is:", "[Contact information for your lawyer].", "Thank you for your cooperation."],
  },
  LIMIT_HOW_YOU_CONTACT_ME: {
    goal: "LIMIT_HOW_YOU_CONTACT_ME",
    title: "Here is how you may contact me",
    saying: "I want to specify how the debt collector can contact me.",
    file: "cfpb_debt-collection-letter-5_heres-how-to-contact-me.doc",
    salutation: "named",
    body: [
      OPEN,
      "You can contact me about this debt, but only in the way I say below. Don’t contact me about this debt in other way, or at any other place or time. It is inconvenient to me to be contacted except as I authorize below.",
      "You can only contact me at:",
      "[Mailing address if you want to get mail]",
      "[Phone number and convenient times if you want to be contacted by phone]",
      "[EMPLOYER]My employer prohibits me from receiving communications like this at work.",
      "Thank you for your cooperation.",
    ],
  },
};

export interface AssembledLetter {
  goal: UserGoal;
  header: string[];
  salutation: string;
  paragraphs: string[];
  closing: string[];
  basedOn: string;
  /** Placeholders the user has not filled in yet; the letter shows them in brackets. */
  unfilled: string[];
}

/** Plain-code assembly. Takes only a goal code and local details: no model output can enter. */
export function assembleLetter(goal: UserGoal, d: Details): AssembledLetter {
  const t = TEMPLATES[goal];
  const unfilled: string[] = [];
  const v = (val: string, placeholder: string) => {
    const s = val.trim();
    if (!s) {
      unfilled.push(placeholder);
      return `[${placeholder}]`;
    }
    return s;
  };
  const fill = (p: string) =>
    p
      .replace("[phone/mail]", v(d.contactMethod, "phone/mail"))
      .replace("[date]", v(d.contactDate, "date"))
      .replace("[any information they gave you about the debt]", v(d.debtDescription, "any information they gave you about the debt"))
      .replace("[Contact information for your lawyer]", v(d.lawyerContact, "Contact information for your lawyer"))
      .replace("[Mailing address if you want to get mail]", v(d.allowedMail, "Mailing address if you want to get mail"))
      .replace("[Phone number and convenient times if you want to be contacted by phone]", v(d.allowedPhone, "Phone number and convenient times if you want to be contacted by phone"));

  const paragraphs: string[] = [];
  for (const p of t.body) {
    if (p.startsWith("[DISPUTE]")) {
      if (d.alsoDispute) paragraphs.push(p.slice("[DISPUTE]".length));
      continue;
    }
    if (p.startsWith("[EMPLOYER]")) {
      if (d.employerProhibits) paragraphs.push(p.slice("[EMPLOYER]".length));
      continue;
    }
    paragraphs.push(fill(p));
  }
  const name = v(d.yourName, "Your name");
  const header = [name, v(d.yourAddress, "Your return address"), v(d.date, "Date"), "", v(d.collectorName, "Debt collector name"), v(d.collectorAddress, "Debt collector address"), "", `Re: ${d.accountNumber.trim() || "[Account number for the debt, if you have it]"}`];
  const salutation = t.salutation === "generic" ? "Dear debt collector:" : `Dear ${d.collectorName.trim() || "[Debt collector name]"}:`;
  return {
    goal,
    header,
    salutation,
    paragraphs,
    closing: ["Sincerely,", name],
    basedOn: `Based on the CFPB sample letter "${t.saying}" (${t.file}), from consumerfinance.gov, page last reviewed ${TEMPLATE_SOURCE.pageLastReviewed}, read ${TEMPLATE_SOURCE.readOn}. The CFPB notes that these sample letters are not legal advice.`,
    unfilled: [...new Set(unfilled)],
  };
}

export const letterToText = (l: AssembledLetter) => [...l.header, "", l.salutation, "", ...l.paragraphs.flatMap((p) => [p, ""]), ...l.closing].join("\n");
