/**
 * Fast, offline token count estimator (~4 chars per token).
 * Always labeled as an estimate per brief Section 4 & 13.
 */
export function estimateTokens(text: string): number {
  if (text.length === 0) {
    return 0;
  }
  return Math.ceil(text.length / 4);
}
