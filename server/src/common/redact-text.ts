/** Hides secrets and email addresses inside ordinary sentences. */
export const redactText = (text: string) =>
  text
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[redacted]')
    .replace(/\b[\w.%+-]+@[\w-]+(\.[\w-]+)+\b/g, '[email]')
    .replace(
      /\b(pass(word|code|phrase)?|pwd|token|secret|api[ _-]?key|pin|otp)(\s*[:=]\s*|\s+is\s+(?=["'`]))("[^"]*"|'[^']*'|`[^`]*`|\S+)/gi,
      '$1$3[redacted]',
    )
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}\b/g, '[redacted]');
