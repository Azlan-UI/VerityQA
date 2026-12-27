import { CaseIcon } from '../../components/visuals/CaseIcon'
import { RedThread } from '../../components/visuals/RedThread'
import { ToolLogo, type Tool } from '../../components/visuals/ToolLogo'

const STEPS = [
  { icon: 'connections', title: 'Connect', text: 'Add your website, or bring a Postman or OpenAPI file.' },
  { icon: 'discovery', title: 'Discover', text: 'VerityQA finds the pages, forms and API calls. It only looks and changes nothing.' },
  { icon: 'test-cases', title: 'Plan', text: 'AI drafts the test cases from what was found. You can also write your own.' },
  { icon: 'requirements', title: 'Approve', text: 'Read each test and change what you like. Nothing runs until you say so.' },
  { icon: 'report', title: 'Prove', text: 'Run the tests and get a report with screenshots, logs and timings.' },
]

const CHECKS = [
  { name: 'Browser and UI', question: 'Does the page show and behave correctly?' },
  { name: 'API', question: 'Does the API answer correctly?' },
  { name: 'Wrong input', question: 'Is wrong or missing input refused?' },
  { name: 'Edge cases', question: 'Do unusual values work, such as 0 or a very long text?' },
  { name: 'Regression', question: 'Does an old feature still work after a change?' },
  { name: 'Accessibility', question: 'Can people with disabilities use the page?' },
  { name: 'Load', question: 'Does it stay fast with the usual number of users?' },
  { name: 'Stress and spikes', question: 'Does it survive a sudden rush of users?' },
]

const TOOLS: { name: Tool; job: string }[] = [
  { name: 'Playwright', job: 'Runs the browser tests' },
  { name: 'Postman', job: 'Import your collections' },
  { name: 'OpenAPI', job: 'Import your API file' },
  { name: 'k6', job: 'Runs the load tests' },
  { name: 'axe-core', job: 'Checks accessibility' },
  { name: 'Ollama', job: 'Runs the AI, with no paid service' },
]

/** What VerityQA does, below the form. */
export function ProductStory() {
  return (
    <div className="story">
      <section id="how-it-works" className="story__part" aria-labelledby="story-steps">
        <h2 id="story-steps">From “I think it works” to “here is the proof”</h2>
        <div className="story__board">
          <RedThread />
          <ol className="story__steps">
            {STEPS.map(({ icon, title, text }) => (
              <li key={title} className="card"><CaseIcon name={icon} /><h3>{title}</h3><p>{text}</p></li>
            ))}
          </ol>
        </div>
      </section>
      <section className="story__part" aria-labelledby="story-checks">
        <h2 id="story-checks">Every question your users would ask, asked first</h2>
        <dl className="story__checks">
          {CHECKS.map(({ name, question }) => (
            <div key={name}><dt>{name}</dt><dd>{question}</dd></div>
          ))}
        </dl>
      </section>
      <section className="story__part" aria-labelledby="story-tools">
        <h2 id="story-tools">Built on tools developers already trust</h2>
        <ul className="story__tools">
          {TOOLS.map(({ name, job }) => (
            <li key={name}><ToolLogo name={name} /><div><strong>{name}</strong><span>{job}</span></div></li>
          ))}
        </ul>
      </section>
      <section className="story__part story__end">
        <h2>Stop guessing. Start proving.</h2>
        <a className="button" href="#account">Get started</a>
      </section>
    </div>
  )
}
