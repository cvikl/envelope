// Deterministic "Official CFPB guidance" panel and deterministic option explanations.
// Shown when the grounded cloud answer is unavailable or has no approved source, and offline.
// Paraphrased from consumerfinance.gov pages read on Nov 29, 2026; each point names its page.

import type { ChecklistItem, Packet, QuestionChip, UserGoal } from "./schema";

export interface GuidancePoint {
  text: string;
  source: string;
  url: string;
}

const ASK = "https://www.consumerfinance.gov/ask-cfpb/what-should-i-do-when-a-debt-collector-contacts-me-en-1695/";
const DISPUTED = "https://www.consumerfinance.gov/ask-cfpb/can-a-debt-collector-still-collect-a-debt-after-ive-disputed-it-en-338/";
const MVN = "https://www.consumerfinance.gov/compliance/compliance-resources/other-applicable-requirements/debt-collection/forms-and-samples/";

export const GUIDANCE_READ_ON = "2026-11-29";

export function officialGuidance(p: Packet): GuidancePoint[] {
  const pts: GuidancePoint[] = [
    {
      text: "When a debt collector first contacts you, it generally has to give you validation information, including the name of the creditor, the amount, and how to dispute the debt.",
      source: "CFPB: What should I do when a debt collector contacts me? (last reviewed Oct 15, 2026)",
      url: ASK,
    },
  ];
  if (p.days_remaining !== null && p.window_open) {
    pts.push({
      text: `The letter prints a dispute end date, ${p.days_remaining} day${p.days_remaining === 1 ? "" : "s"} from today on this device. In the CFPB's model notice, a collector that receives a written dispute by that date must stop collecting the disputed amount until it sends information showing you owe it.`,
      source: "CFPB Model Validation Notice (Regulation F, Appendix B)",
      url: MVN,
    });
  } else if (p.days_remaining !== null && !p.window_open) {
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
  if (p.not_found.length) {
    pts.push({
      text: `Some validation items were not found in the reviewed text (${p.not_found.map(itemLabel).join(", ").toLowerCase()}). You can ask the collector for that information in writing.`,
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
  NOT_MY_DEBT: {
    text: "Tells the collector you are not responsible for the debt, asks for the documents that make them believe you are, asks them to stop other contact and to record the debt as disputed. Stopping contact does not cancel a debt; the collector could still take other action, such as a lawsuit or credit reporting.",
    source: "CFPB sample letter 1, Background",
    url: ASK,
  },
  NEED_MORE_INFORMATION: {
    text: "Asks why they think you owe the debt, the amount and age of the debt, and their authority to collect. The CFPB says your rights to verification information are greater within the 30-day period, and a collector may not be obliged to give everything you ask for.",
    source: "CFPB sample letter 2, Background",
    url: ASK,
  },
  STOP_CONTACTING_ME: {
    text: "Asks the collector to stop all communication about the debt, optionally recording that you dispute it. Stopping contact does not cancel the debt.",
    source: "CFPB sample letter 3",
    url: ASK,
  },
  CONTACT_MY_LAWYER_ONLY: {
    text: "Tells the collector to contact your lawyer about the debt and not to contact you directly.",
    source: "CFPB sample letter 4",
    url: ASK,
  },
  LIMIT_HOW_YOU_CONTACT_ME: {
    text: "Tells the collector the only way, place and time they may contact you, and optionally that your employer prohibits such calls at work.",
    source: "CFPB sample letter 5",
    url: ASK,
  },
};

export const CHIP_LABEL: Record<QuestionChip, string> = {
  WHAT_IS_AN_ITEMIZATION_DATE: "What is an itemization date?",
  WHY_ASK_FOR_VERIFICATION: "Why ask for verification?",
  WHAT_HAPPENS_AFTER_I_DISPUTE: "What happens after I dispute?",
  HOW_DO_I_SEND_THIS: "How do I send this?",
};

export const CHIP_LOCAL: Record<QuestionChip, GuidancePoint> = {
  WHAT_IS_AN_ITEMIZATION_DATE: {
    text: "It is the reference date the collector uses to show how the debt changed. In the CFPB's model notice it is the 'As of' date: what you owed then, then interest, fees, and payments or credits since, then the total now.",
    source: "CFPB Model Validation Notice",
    url: MVN,
  },
  WHY_ASK_FOR_VERIFICATION: {
    text: "Verification makes the collector show why they believe you owe the debt and how the amount was calculated, before you decide what to do.",
    source: "CFPB sample letter 2",
    url: ASK,
  },
  WHAT_HAPPENS_AFTER_I_DISPUTE: {
    text: "A written dispute sent within 30 days of the validation notice requires the collector to stop collection activity until it has sent you verification that responds to your dispute. After that, collection can restart; if you still disagree, you may continue to dispute the debt. Keep a record of every letter and call.",
    source: "CFPB: Can a debt collector still collect a debt after I've disputed it? (last reviewed Dec 9, 2024)",
    url: DISPUTED,
  },
  HOW_DO_I_SEND_THIS: {
    text: "Print the letter, sign it, keep a copy, and consider certified mail or another method that shows when it was received.",
    source: "CFPB sample letters, How to use this sample letter",
    url: ASK,
  },
};

const ITEM_LABEL: Record<ChecklistItem, string> = {
  COLLECTOR_NAME: "Debt collector's name",
  CREDITOR_NAME: "Creditor's name",
  ITEMIZATION_DATE: "Itemization date",
  AMOUNT_ON_ITEMIZATION_DATE: "Amount on the itemization date",
  INTEREST_SINCE_ITEMIZATION: "Interest since then",
  FEES_SINCE_ITEMIZATION: "Fees since then",
  PAYMENTS_SINCE_ITEMIZATION: "Payments or credits since then",
  CURRENT_AMOUNT: "Current amount",
  DISPUTE_END_DATE: "Dispute end date",
};
export const itemLabel = (i: ChecklistItem) => ITEM_LABEL[i];
