import { ValidateBy, type ValidationArguments } from 'class-validator';

/** The words that most guessed passwords are built from. */
const COMMON = new Set(
  (
    'password passwort passcode admin administrator welcome letmein login qwerty qwertyuiop qwertz azerty ' +
    'asdf asdfgh asdfghjkl qwer zxcvbn zxcvbnm qaz qazwsx abc abcd abcde abcdef iloveyou monkey dragon ' +
    'football cricket baseball sunshine princess superman batman trustno master shadow secret changeme ' +
    'default guest root test tester testing user pakistan lahore islamabad karachi verityqa sherlock'
  ).split(' '),
);
const LOOKALIKES: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};

function isCommon(password: string): boolean {
  const lower = password.toLowerCase();
  const letters = lower.replace(/[^a-z]/g, '');
  // P@ssw0rd123! is "password" with a tail.
  const spelled = lower
    .replace(/[^a-z]+$/, '')
    .replace(/[013457@$!]/g, (sign) => LOOKALIKES[sign])
    .replace(/[^a-z]/g, '');
  return COMMON.has(letters) || COMMON.has(spelled) || new Set(lower).size < 6;
}

/** What is wrong with a new password, or null. The sign-up page shows the same rules. */
export function passwordProblem(
  password: unknown,
  person: { name?: unknown; email?: unknown } = {},
): string | null {
  if (typeof password !== 'string' || password.length < 10)
    return 'password must have at least 10 characters';
  // bcrypt reads no more than 72 bytes, so a longer password would be cut off unseen.
  if (Buffer.byteLength(password) > 72)
    return 'password must have at most 72 characters';
  if (!/\p{Ll}/u.test(password) || !/\p{Lu}/u.test(password))
    return 'password must contain a small and a capital letter';
  if (!/\d/.test(password)) return 'password must contain a number';
  if (!/[^\p{L}\d]/u.test(password))
    return 'password must contain a symbol, such as ! or -';
  const lower = password.toLowerCase();
  const personal = [person.name, person.email]
    .flatMap((text) =>
      typeof text === 'string'
        ? text
            .toLowerCase()
            .split('@')[0]
            .split(/[^\p{L}\d]+/u)
        : [],
    )
    .some((part) => part.length >= 4 && lower.includes(part));
  if (personal) return 'password must not contain your name or email address';
  if (isCommon(password))
    return 'password is too easy to guess, choose a less common one';
  return null;
}

/** Checks a password together with the name and email of the same request. */
export function IsStrongPassword(): PropertyDecorator {
  return ValidateBy({
    name: 'isStrongPassword',
    validator: {
      validate: (value: unknown, args?: ValidationArguments) =>
        passwordProblem(value, args?.object) === null,
      defaultMessage: (args?: ValidationArguments) =>
        passwordProblem(args?.value, args?.object) ?? 'password is not valid',
    },
  });
}
