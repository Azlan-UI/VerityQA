import { passwordProblem } from './password-rules';

describe('passwordProblem', () => {
  const person = { name: 'Irene Adler', email: 'violin.player@example.com' };

  it.each(['Gaslight-221b', 'Tr0ut & Milk!', 'Übergröße-77x'])(
    'accepts %s',
    (password) => expect(passwordProblem(password, person)).toBeNull(),
  );

  it.each([
    ['Short-1a', /10 characters/],
    [`Aa1-${'x'.repeat(69)}`, /at most 72/],
    [`Aa1-${'ü'.repeat(40)}`, /at most 72/],
    ['gaslight-221b', /capital letter/],
    ['GASLIGHT-221B', /small/],
    ['Gaslight-lamp', /number/],
    ['Gaslight221bb', /symbol/],
    ['Adler-221-Fog', /your name/],
    ['My-Violin-221', /your name or email/],
    ['Password123!', /easy to guess/],
    ['P@ssw0rd2026!', /easy to guess/],
    ['Aaaaaaaa-111', /easy to guess/],
    [undefined, /10 characters/],
  ])('refuses %s', (password, problem) =>
    expect(passwordProblem(password, person)).toMatch(problem),
  );
});
