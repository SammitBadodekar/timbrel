/** The same lane geometry is retained while stems decode. A breathing flat
 * waveform resolves into cached peaks without displacing the transport. */
export default function StudioSkeleton() {
  return (
    <div className="studio-skeleton" role="status" aria-label="Loading studio">
      <div className="skeleton h-12 mb-5 w-72 rounded-lg" />
      <div className="surface overflow-hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <div className="skeleton-row" key={i}>
            <div className="skeleton h-3 w-28 rounded-md" />
            <div className="breathing-line" />
          </div>
        ))}
      </div>
      <span className="sr-only">Getting your instruments ready…</span>
    </div>
  );
}
