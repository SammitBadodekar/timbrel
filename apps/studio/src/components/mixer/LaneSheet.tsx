/**
 * Per-lane controls on touch layouts: volume (same gain law and 0 dB tick as
 * the desktop fader), pan, solo and mute, with 44 px targets. Opened from the
 * lane name; keeps the last lane while it slides out.
 */
import { useEffect, useState } from "react";
import type { StemKind } from "@core/stems";
import { Sheet } from "./Sheet";
import { useLaneMix } from "./laneMix";
import { UNITY_POS, formatDb, posToGain } from "./music";

export function LaneSheet({
  kind,
  onClose,
}: {
  kind: StemKind | null;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<StemKind | null>(kind);
  useEffect(() => {
    if (kind) setShown(kind);
  }, [kind]);
  return (
    <Sheet
      open={!!kind}
      onOpenChange={(o) => !o && onClose()}
      title={shown ? <LaneTitle kind={shown} /> : ""}
      className="mx-lane-sheet"
    >
      {shown && <LaneControls kind={shown} />}
    </Sheet>
  );
}

function LaneTitle({ kind }: { kind: StemKind }) {
  const { label, hue } = useLaneMix(kind);
  return (
    <>
      <span className="mx-sheet-dot" style={{ background: hue }} aria-hidden="true" />
      {label}
    </>
  );
}

function LaneControls({ kind }: { kind: StemKind }) {
  const { mix, label, hue, update, pos, pan } = useLaneMix(kind);
  return (
    <div
      className="mx-lane-controls"
      data-muted={mix.muted}
      style={{ "--hue": hue } as React.CSSProperties}
    >
      <div className="mx-sheet-field">
        <div className="mx-sheet-field-head">
          <span>Volume</span>
          <span className="mx-sheet-value">{formatDb(mix.gain)}</span>
          {mix.gain !== 1 && (
            <button className="mx-sheet-reset" onClick={() => update({ gain: 1 })}>
              Reset to 0 dB
            </button>
          )}
        </div>
        <div
          className="mx-fader is-large"
          style={{ "--p": pos, "--unity": UNITY_POS } as React.CSSProperties}
        >
          <span className="mx-fader-unity" aria-hidden="true" />
          <input
            type="range"
            min={0}
            max={1000}
            step={5}
            value={Math.round(pos * 1000)}
            onChange={(e) => update({ gain: posToGain(Number(e.target.value) / 1000) })}
            aria-label={`${label} volume`}
            aria-valuetext={formatDb(mix.gain)}
          />
        </div>
      </div>
      <div className="mx-sheet-field">
        <div className="mx-sheet-field-head">
          <span>Pan</span>
          <span className="mx-sheet-value">{pan === "C" ? "Centre" : pan}</span>
          {pan !== "C" && (
            <button className="mx-sheet-reset" onClick={() => update({ pan: 0 })}>
              Centre
            </button>
          )}
        </div>
        <div className="mx-pan-large">
          <span aria-hidden="true">L</span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={mix.pan}
            onChange={(e) => update({ pan: Number(e.target.value) })}
            aria-label={`${label} pan`}
            aria-valuetext={pan === "C" ? "Centre" : pan}
          />
          <span aria-hidden="true">R</span>
        </div>
      </div>
      <div className="mx-sheet-toggles">
        <button
          className="mx-sheet-toggle mx-solo"
          aria-pressed={mix.soloed}
          aria-label={`Solo ${label}`}
          onClick={() => update({ soloed: !mix.soloed })}
        >
          <span className="mx-sheet-glyph" aria-hidden="true">S</span>
          Solo
        </button>
        <button
          className="mx-sheet-toggle mx-mute"
          aria-pressed={mix.muted}
          aria-label={`Mute ${label}`}
          onClick={() => update({ muted: !mix.muted })}
        >
          <span className="mx-sheet-glyph" aria-hidden="true">M</span>
          {mix.muted ? "Muted" : "Mute"}
        </button>
      </div>
    </div>
  );
}
