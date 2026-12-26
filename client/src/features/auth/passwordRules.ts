/** The server applies the same rules (server/src/auth/password-rules.ts) and has the last word. */
export interface Person {
  name: string
  email: string
}

const COMMON = new Set(
  ('password passwort passcode admin administrator welcome letmein login qwerty qwertyuiop qwertz azerty ' +
    'asdf asdfgh asdfghjkl qwer zxcvbn zxcvbnm qaz qazwsx abc abcd abcde abcdef iloveyou monkey dragon ' +
    'football cricket baseball sunshine princess superman batman trustno master shadow secret changeme ' +
    'default guest root test tester testing user pakistan lahore islamabad karachi verityqa sherlock').split(' '),
)
const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' }

function isCommon(password: string): boolean {
  const lower = password.toLowerCase()
  const letters = lower.replace(/[^a-z]/g, '')
  const spelled = lower
    .replace(/[^a-z]+$/, '')
    .replace(/[013457@$!]/g, (sign) => LOOKALIKES[sign])
    .replace(/[^a-z]/g, '')
  return COMMON.has(letters) || COMMON.has(spelled) || new Set(lower).size < 6
}

function isPersonal(password: string, { name, email }: Person): boolean {
  const lower = password.toLowerCase()
  return [name, email]
    .flatMap((text) => text.toLowerCase().split('@')[0].split(/[^\p{L}\d]+/u))
    .some((part) => part.length >= 4 && lower.includes(part))
}

const bytes = (password: string) => new TextEncoder().encode(password).length

const RULES: { label: string; met: (password: string, person: Person) => boolean }[] = [
  { label: '10 to 72 characters', met: (password) => password.length >= 10 && bytes(password) <= 72 },
  { label: 'A small and a capital letter', met: (password) => /\p{Ll}/u.test(password) && /\p{Lu}/u.test(password) },
  { label: 'A number', met: (password) => /\d/.test(password) },
  { label: 'A symbol, such as ! or -', met: (password) => /[^\p{L}\d]/u.test(password) },
  { label: 'Not your name or email', met: (password, person) => password !== '' && !isPersonal(password, person) },
  { label: 'Not a common password', met: (password) => password !== '' && !isCommon(password) },
]

export function checkPassword(password: string, person: Person) {
  const rules = RULES.map(({ label, met }) => ({ label, met: met(password, person) }))
  const missing = rules.filter(({ met }) => !met).length
  const level = missing > 2 ? 1 : missing > 0 ? 2 : password.length < 14 ? 3 : 4
  return { rules, valid: missing === 0, level, label: ['Weak', 'Not strong enough', 'Strong', 'Very strong'][level - 1] }
}

/** Four groups of four characters, without the ones that look alike. */
export function suggestPassword(person: Person): string {
  const signs = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  for (;;) {
    // Numbers from 220 up are dropped, so that every character is equally likely.
    const picks = [...crypto.getRandomValues(new Uint8Array(64))].filter((n) => n < signs.length * 4).slice(0, 16)
    const password = picks.map((n) => signs[n % signs.length]).join('').replace(/(.{4})(?=.)/g, '$1-')
    if (picks.length === 16 && checkPassword(password, person).valid) return password
  }
}

const DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com']
/** Real providers that only look like a slip. */
const REAL = ['mail.com', 'ymail.com', 'email.com']

/** The likely address behind a slip such as "gmial.com", or null. */
export function correctEmail(email: string): string | null {
  const [, user, domain] = /^([^@\s]+)@([^@\s]+)$/.exec(email.trim().toLowerCase()) ?? []
  if (!domain || DOMAINS.includes(domain) || REAL.includes(domain)) return null
  const meant = DOMAINS.find((known) => isOneSlip(domain, known))
  return meant ? `${user}@${meant}` : null
}

/** One letter too many, missing or wrong, or two neighbours swapped. */
function isOneSlip(typed: string, known: string): boolean {
  let start = 0
  while (start < known.length && typed[start] === known[start]) start++
  const typedRest = typed.slice(start)
  const knownRest = known.slice(start)
  return (
    typedRest.slice(1) === knownRest ||
    typedRest === knownRest.slice(1) ||
    typedRest.slice(1) === knownRest.slice(1) ||
    (typedRest[0] === knownRest[1] && typedRest[1] === knownRest[0] && typedRest.slice(2) === knownRest.slice(2))
  )
}
