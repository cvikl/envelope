// Deterministic "Official CFPB guidance" panel and deterministic option explanations.
// Shown when the grounded cloud answer is unavailable or has no approved source, and offline.
// Paraphrased from consumerfinance.gov pages read on Nov 29, 2026; each point names its page.

import type { ChecklistItem, Packet, UserGoal } from "../core/packet";
import type { QuestionChip } from "../core/prompts";

export interface GuidancePoint {
  text: string;
  source: string;
  url: string;
}

const ASK = "https://www.consumerfinance.gov/ask-cfpb/what-should-i-do-when-a-debt-collector-contacts-me-en-1695/";
const DISPUTED = "https://www.consumerfinance.gov/ask-cfpb/can-a-debt-collector-still-collect-a-debt-after-ive-disputed-it-en-338/";
const MVN = "https://www.consumerfinance.gov/compliance/compliance-resources/other-applicable-requirements/debt-collection/forms-and-samples/";

export const GUIDANCE_READ_ON = "2026-11-29";

/** `confirmed` is true only when plain code confirmed a printed end date (record.ts). */
export function officialGuidance(p: Packet, confirmed: boolean): GuidancePoint[] {
  const pts: GuidancePoint[] = [
    {
      text: "When a debt collector first contacts you, it generally has to give you validation information, including the name of the creditor, the amount, and how to dispute the debt.",
      source: "CFPB: What should I do when a debt collector contacts me? (last reviewed Oct 15, 2026)",
      url: ASK,
    },
  ];
  if (confirmed && p.window_open) {
    pts.push({
      text: `The letter prints a dispute end date, ${p.days_remaining} day${p.days_remaining === 1 ? "" : "s"} from today on this device. In the CFPB's model notice, a collector that receives a written dispute by that date must stop collecting the disputed amount until it sends information showing you owe it.`,
      source: "CFPB Model Validation Notice (Regulation F, Appendix B)",
      url: MVN,
    });
  } else if (confirmed && !p.window_open) {
    pts.push({
      text: "The printed dispute end date has passed on this device's calendar. The CFPB still suggests asking for what you need in writing even after 30 days.",
      source: "CFPB: What should I do when a debt collector contacts me?",
      url: ASK,
    });
  } else {
    pts.push({
      text: "No confirmed printed dispute end date was found in the reviewed text. The CFPB says that in certain situations you only have 30 days after you are contacted to ask for certain information, so act as soon as possible.",
      source: "CFPB: What should I do when a debt collector contacts me?",
      url: ASK,
    });
  }
  if (p.items_not_found.length) {
    pts.push({
      text: `Some validation items were not found in the reviewed text (${p.items_not_found.map(itemLabel).join(", ").toLowerCase()}). You can ask the collector for that information in writing.`,
      source: "CFPB sample letter: I need more information about this debt",
      url: ASK,
    });
  }
  pts.push({
    text: "Keep copies of every letter you send and receive, and consider certified mail so you can show when your letter arrived.",
    source: "CFPB sample letters, How to use this sample letter",
    url: ASK,
  });
  pts.push({
    text: "Avoiding or ignoring a valid debt usually does not make the collector go away; it may lead to other ways of collecting, including a lawsuit.",
    source: "CFPB: What should I do when a debt collector contacts me?",
    url: ASK,
  });
  return pts;
}

export const OPTION_LOCAL: Record<UserGoal, GuidancePoint> = {
  DO_NOT_RECOGNISE: {
    text: "Tells the collector you are not responsible for the debt, asks for the documents that make them believe you are, asks them to stop other contact and to record the debt as disputed. Stopping contact does not cancel a debt; the collector could still take other action, such as a lawsuit or credit reporting.",
    source: "CFPB sample letter: This is not my debt",
    url: ASK,
  },
  NEED_MORE_INFORMATION: {
    text: "Asks why they think you owe the debt, the amount and age of the debt, and their authority to collect. The CFPB says your rights to verification information are greater within the 30-day period, and a collector may not be obliged to give everything you ask for.",
    source: "CFPB sample letter: Tell me more about this debt",
    url: ASK,
  },
  ALREADY_PAID: {
    text: "The CFPB does not publish a sample letter for a debt you have already paid, so Envelope does not write one. The tear-off form on a validation notice has an 'Other' box where you can say so; keep your proof of payment and send copies, never originals.",
    source: "CFPB Model Validation Notice (dispute form) and CFPB sample letters",
    url: MVN,
  },
  STOP_CONTACT: {
    text: "Asks the collector to stop all communication about the debt and records that you dispute it. Stopping contact does not cancel the debt.",
    source: "CFPB sample letter: I want the debt collector to stop contacting me",
    url: ASK,
  },
};

export const CHIP_LOCAL: Record<QuestionChip, GuidancePoint> = {
  WHAT_IS_THIS_LETTER: {
    text: "A validation notice is the letter a debt collector must send when it first contacts you. It names the creditor, the amount and how to dispute the debt, and it prints the end of a 30-day dispute period.",
    source: "CFPB: What should I do when a debt collector contacts me?",
    url: ASK,
  },
  WHAT_HAPPENS_IF_I_DISPUTE: {
    text: "A written dispute sent within 30 days of the validation notice requires the collector to stop collection activity until it has sent you verification that responds to your dispute. After that, collection can restart; if you still disagree, you may continue to dispute the debt.",
    source: "CFPB: Can a debt collector still collect a debt after I've disputed it? (last reviewed Dec 9, 2024)",
    url: DISPUTED,
  },
  WHAT_IF_THE_WINDOW_HAS_CLOSED: {
    text: "The CFPB still suggests asking for what you need in writing after 30 days. Your rights to verification are greater inside the period, so a collector may not have to give you everything you ask for.",
    source: "CFPB: What should I do when a debt collector contacts me?",
    url: ASK,
  },
  WHAT_SHOULD_I_KEEP: {
    text: "Keep the letter, a copy of every letter you send, and proof of when it arrived, such as a certified mail receipt. Keep notes of every call with the date and time.",
    source: "CFPB sample letters, How to use this sample letter",
    url: ASK,
  },
};

const ITEM_LABEL: Record<ChecklistItem, string> = {
  ITEMIZATION: "Itemization of the debt",
  ITEMIZATION_DATE: "Itemization date",
  CURRENT_AMOUNT: "Current amount",
  DISPUTE_END_DATE: "Dispute end date",
  COLLECTOR_NAME: "Debt collector's name",
  CREDITOR_NAME: "Creditor's name",
};
export const itemLabel = (i: ChecklistItem) => ITEM_LABEL[i];
