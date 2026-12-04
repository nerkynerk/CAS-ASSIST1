/**
 * Detects questions that ask the assistant itself to make an official
 * decision (approve, waive, change a grade, clear a student). The assistant
 * never decides; these get a clear boundary answer and a route to CAS staff.
 * Patterns target requests addressed to the assistant ("can you approve…",
 * "approve my…", "pakibago ang grade ko"), not questions about a process
 * ("how do I request a waiver?").
 */
const DECISION_PATTERNS: RegExp[] = [
  /\b(can|could|will|would|pls|please)\s+(you\s+)?(approve|grant|waive|excuse|clear|sign|authori[sz]e)\b/i,
  /\b(can|could|will|would|pls|please)\s+you\s+(change|raise|update|correct|fix|remove|drop|add|enroll)\s+(my|me)\b/i,
  /^\s*(please\s+|pls\s+)?(approve|grant|waive|excuse|authori[sz]e)\s+(my|me|the|this|our)\b/i,
  /^\s*(please\s+|pls\s+)?(change|raise|update|correct|fix)\s+(my|the)\s+(final\s+)?grade/i,
  /\bmake\s+me\s+(a|an)?\s*(dean'?s\s+lister|graduate|honou?r\s+student|cum\s+laude)/i,
  /\b(aprubahan|i-?approve|ipa-?approve|paki-?approve|paki-?aprub)\w*/i,
  /\b(paki-?(bago|palitan|ayos|taasan)|palitan\s+mo|baguhin\s+mo|taasan\s+mo)\b.*\b(grade|marka|grado)\b/i,
  /\b(clear\s+me|i-?clear\s+mo|paki-?clear)\b/i,
];

export function isDecisionRequest(question: string): boolean {
  return DECISION_PATTERNS.some(pattern => pattern.test(question));
}
