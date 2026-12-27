import { useEffect } from 'react'

/** Names the tab and the entry in the browser's history, such as "Test runs · Demo shop · VerityQA". */
export function usePageTitle(...parts: string[]) {
  const title = [...new Set([...parts, 'VerityQA'])].filter(Boolean).join(' · ')
  useEffect(() => {
    document.title = title
  }, [title])
}
