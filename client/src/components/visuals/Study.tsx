/** The gaslight on the study wall behind every screen. */
export function Study() {
  return (
    <div className="study" aria-hidden="true">
      <span className="study__wall" data-depth="8" />
      <span className="study__light" data-depth="-70" />
      <span className="study__light study__light--far" data-depth="40" />
    </div>
  )
}
