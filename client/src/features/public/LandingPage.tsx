import { Link } from 'react-router-dom'
import { BakerStreet } from '../../components/visuals/BakerStreet'
import { usePageTitle } from '../../hooks/usePageTitle'
import './landing.css'
import { ProductPreview } from './ProductPreview'
import { ProductStory } from './ProductStory'
import { PublicLayout } from './PublicLayout'

/** The first page for whoever is not signed in. */
export function LandingPage() {
  usePageTitle('Find the bugs before your users do')
  return (
    <PublicLayout>
      <BakerStreet />
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero__text">
          <h1 id="landing-title">Find the bugs before your users do</h1>
          <p>Connect your website or API. VerityQA explores it, drafts the tests, runs what you approve and shows you the proof.</p>
          <div className="row-actions">
            <Link viewTransition className="button" to="/register">Create account</Link>
            <Link viewTransition className="button button--secondary" to="/sample-report">See a sample report</Link>
          </div>
        </div>
        <ProductPreview />
      </section>
      <ProductStory />
    </PublicLayout>
  )
}
