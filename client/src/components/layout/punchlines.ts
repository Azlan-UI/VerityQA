/** One line about VerityQA for each screen. The first match counts. */
const PUNCHLINES: [RegExp, string][] = [
  [/\/connections/, 'Your site, your rules. We only test what you allow.'],
  [/\/discovery/, "We map every page, form and API call. You don't write a line."],
  [/\/api-endpoints/, 'Bring your Postman or OpenAPI file. Leave with tests.'],
  [/\/requirements/, 'Say what matters in plain words. We find what is missing.'],
  [/\/test-cases/, 'AI drafts the tests. Nothing runs until you say so.'],
  [/\/(test-)?runs/, 'Every pass and every fail comes with proof.'],
  [/\/performance/, 'Find your breaking point before your users do.'],
  [/\/report/, 'From "I think it works" to "here is the proof".'],
  [/^\/admin/, 'Run the platform. Leave the projects to their owners.'],
  [/^\/projects\/./, 'Discover, plan, approve, run, report. All in one place.'],
  [/^\/projects/, 'One project for each product. Every bug has an address.'],
]

export function punchlineFor(path: string): string {
  return PUNCHLINES.find(([pattern]) => pattern.test(path))?.[1] ?? 'Stop guessing. Start proving.'
}
