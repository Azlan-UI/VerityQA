const STORE = 'verityqa_google'
const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'

interface Started {
  state: string
  nonce: string
  from: string
}

export type GoogleReturn = { credential: string; nonce: string; from: string } | { error: string }

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/**
 * Leaves for Google, which sends the person back to /login with a signed
 * statement of who they are. No script of Google runs on this site.
 */
export function goToGoogle(clientId: string, from: string) {
  const started: Started = { state: random(), nonce: random(), from }
  sessionStorage.setItem(STORE, JSON.stringify(started))
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${window.location.origin}/login`,
    response_type: 'id_token',
    scope: 'openid email profile',
    prompt: 'select_account',
    state: started.state,
    nonce: started.nonce,
  })
  window.location.assign(`${AUTHORIZE}?${query}`)
}

/** Reads what Google sent back, and removes it from the address and the history. */
function readReturn(): GoogleReturn | null {
  if (window.location.pathname !== '/login') return null
  const answer = new URLSearchParams(window.location.hash.slice(1))
  if (!answer.has('id_token') && !answer.has('error')) return null
  window.history.replaceState(null, '', '/login')
  let started: Started | null = null
  try {
    started = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Started | null
    sessionStorage.removeItem(STORE)
  } catch {
    // Without storage the answer cannot be checked, so it is refused below.
  }
  // Otherwise another site could sign somebody in to an account that is not theirs.
  if (!started || answer.get('state') !== started.state) return { error: 'This sign-in did not start here. Try again.' }
  const credential = answer.get('id_token')
  if (credential) return { credential, nonce: started.nonce, from: started.from }
  return { error: answer.get('error') === 'access_denied' ? 'You cancelled the sign-in with Google.' : 'Google could not sign you in. Try again.' }
}

// Read while the page loads, before the router sees the address.
let waiting = readReturn()

/** What Google sent back, once. */
export function takeGoogleReturn(): GoogleReturn | null {
  const answer = waiting
  waiting = null
  return answer
}
