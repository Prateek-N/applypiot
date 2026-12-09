/** Confirmation-page detection (F6.3). Shared so the server can double-check reported text. */
const SUCCESS_PATTERNS = [
  /thank(s| you) for (applying|your application|your interest)/i,
  /application (has been |was )?(submitted|received)/i,
  /we('ve| have) received your application/i,
  /your application (is|has been) (on its way|complete|submitted)/i,
  /successfully (submitted|applied)/i,
  /application complete/i,
];

export function looksLikeConfirmation(text: string): boolean {
  return SUCCESS_PATTERNS.some((re) => re.test(text));
}

const BLOCKER_PATTERNS: Array<[RegExp, string]> = [
  [/recaptcha|hcaptcha|cf-turnstile|captcha/i, "captcha"],
  [/verify (that )?you('| a)re (a )?human|are you a robot|security check/i, "captcha"],
  [/sign in to (continue|apply)|log ?in to (continue|apply)|create an account to apply/i, "login_wall"],
];

/** Detect a CAPTCHA or login wall from page text or markup (section 2: stop and queue). */
export function detectBlocker(textOrHtml: string): string | null {
  for (const [re, kind] of BLOCKER_PATTERNS) if (re.test(textOrHtml)) return kind;
  return null;
}
