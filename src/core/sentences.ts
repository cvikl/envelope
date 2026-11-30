// Sentence-level tests used by checkDisputeLine (30 Nov 2026).

export const DISPUTE = /\bdisput/i;
export const PAYMENT = /\b(pay|payment|paid|remit|due|offer|settle|settlement|accept|expires?)\b/i;

/** A line split into sentences at ". " / "! " / "? " before a capital letter. */
export const sentences = (line: string) => line.split(/(?<=[.!?])\s+(?=[A-Z])/);
