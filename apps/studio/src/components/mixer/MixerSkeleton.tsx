/** Mixer placeholder while the song request is pending: same frame, breathing lanes. */
export function MixerSkeleton({ lanes = 6 }: { lanes?: number }) {
  return (
    <div className="mx-root" aria-busy="true" aria-label="Loading the mixer">
      <header className="mx-top">
        <span className="mx-skel mx-skel-back" />
        <span className="mx-skel mx-skel-title" />
      </header>
      <section className="mx-panel">
        <div className="mx-skel-head" />
        <div className="mx-skel-lanes">
          {Array.from({ length: lanes }, (_, i) => (
            <div key={i} className="mx-skel-lane">
              <span className="mx-skel mx-skel-name" />
              <span className="mx-breathe" />
            </div>
          ))}
        </div>
        <div className="mx-skel-transport" />
      </section>
    </div>
  );
}
