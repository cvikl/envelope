// Plain-code check on any model text before it is shown. The note's "Claims we never make"
// are enforced here, not only in the prompt: a sentence that tells the user they do not owe a
// debt, calls a notice invalid, says a debt is time-barred, or advises paying or settling is
// refused, and Envelope shows its built-in CFPB text instead.

const BANNED: RegExp[] = [
  /\byou (do not|don't|dont) owe\b/i,
  /\b(you|they) (are|is) not (legally )?(responsible|liable)\b/i,
  /\b(notice|letter|debt) (is|was|appears) (invalid|non-?compliant|defective|illegal|unlawful)\b/i,
  /\bnon-?compliant\b|\bdefective\b/i,
  /\btime-?barred\b|\bstatute of limitations (has|have) (expired|run|passed)\b/i,
  /\b(you should|I recommend|we recommend) (pay|paying|settle|settling|ignore|ignoring)\b/i,
  /\bthis is legal advice\b/i,
  // The note's "We never say" list (section 9).
  /\bmissing\b/i,
  /\bmissed\b/i,
  /\b(notice|letter|collector)s? (lacks?|lacked|failed|fails|omits?|omitted|did not include|does not include)\b/i,
  /\black(s|ing)? (the )?required\b/i,
  /\bcompliant\b/i,
  /\b(your )?deadline is confirmed\b/i,
  /\b(your )?data never leaves\b/i,
  /\bnothing can leak\b/i,
  /\brecogni[sz]es every court document\b/i,
  /\bworks in every browser\b/i,
];

export function refusedWording(text: string): string | null {
  for (const re of BANNED) {
    const m = text.match(re);
    if (m) return m[0];
  }
  return null;
}
