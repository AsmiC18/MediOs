/**
 * A result is releasable only after a verifier has signed it.
 * Status and timestamp must both be present so a partial write cannot leak.
 */
export function isReleasedDiagnosticResult(item: {
  status: string;
  verifiedAt: Date | string | null;
}): boolean {
  return item.status === 'VERIFIED' && item.verifiedAt != null;
}
