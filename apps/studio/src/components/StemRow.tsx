import type { StemKind } from "@core/stems";
import { ChevronRight } from "lucide-react";
import { Hint } from "./Hint";
import { UNITY_POS, formatDb, posToGain } from "./mixer/music";
import { useLaneMix } from "./mixer/laneMix";
import { isSmall, shortStemName, type MixerLayout } from "./mixer/layout";

/**
 * Lane header: hue rail, name, fader (one gain law for every lane), dB, pan,
 * S, M. On touch layouts the name opens the lane sheet (`onOpen`); on phones
 * the header narrows to the rail, a short name and S/M, and the fader and
 * pan live only in the sheet.
 */
export default function StemRow({
  kind,
  layout = "desktop",
  onOpen,
}: {
  kind: StemKind;
  layout?: MixerLayout;
  onOpen?: () => void;
}) {
  const { mix, label, hue, update, pos, pan } = useLaneMix(kind);
  const small = isSmall(layout);
  return (
    <div
      className="mx-strip"
      data-muted={mix.muted}
      style={{ "--hue": hue } as React.CSSProperties}
    >
      <span className="mx-rail" aria-hidden="true" />
      <div className="mx-strip-main">
        {onOpen ? (
          <button
            className="mx-strip-name is-button"
            aria-haspopup="dialog"
            aria-label={`${label} mix: volume ${formatDb(mix.gain)}, pan ${pan === "C" ? "centre" : pan}`}
            onClick={onOpen}
          >
            <span className="mx-strip-name-text">{small ? shortStemName(kind) : label}</span>
            <ChevronRight size={12} aria-hidden="true" />
          </button>
        ) : (
          <span className="mx-strip-head">
            <span className="mx-strip-name" title={label}>
              {label}
            </span>
            {mix.muted && <span className="mx-tag">Muted</span>}
          </span>
        )}
        {!small && (
          <>
            <div
              className="mx-fader"
              style={
                {
                  "--p": pos,
                  "--unity": UNITY_POS,
                } as React.CSSProperties
              }
              onDoubleClick={() => update({ gain: 1 })}
            >
              <span className="mx-fader-unity" aria-hidden="true" />
              <input
                type="range"
                min={0}
                max={1000}
                step={5}
                value={Math.round(pos * 1000)}
                onChange={(e) =>
                  update({ gain: posToGain(Number(e.target.value) / 1000) })
                }
                aria-label={`${label} volume`}
                aria-valuetext={formatDb(mix.gain)}
                title="Double-click to reset to 0 dB"
              />
            </div>
            <div className="mx-strip-meta">
              <span className="mx-db">{formatDb(mix.gain)}</span>
              {mix.muted && onOpen && <span className="mx-tag">Muted</span>}
              <label
                className="mx-pan"
                title={`Pan ${pan}`}
                data-centre={pan === "C"}
              >
                <span aria-hidden="true">{pan}</span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={mix.pan}
                  onChange={(e) => update({ pan: Number(e.target.value) })}
                  onDoubleClick={() => update({ pan: 0 })}
                  aria-label={`${label} pan`}
                  aria-valuetext={pan === "C" ? "Centre" : pan}
                />
              </label>
            </div>
          </>
        )}
      </div>
      <div className="mx-sm-group">
        <Hint label={`Solo ${label}`}>
          <button
            className="mx-sm mx-solo"
            aria-label={`Solo ${label}`}
            aria-pressed={mix.soloed}
            onClick={() => update({ soloed: !mix.soloed })}
          >
            S
          </button>
        </Hint>
        <Hint label={`Mute ${label}`}>
          <button
            className="mx-sm mx-mute"
            aria-label={`Mute ${label}`}
            aria-pressed={mix.muted}
            onClick={() => update({ muted: !mix.muted })}
          >
            M
          </button>
        </Hint>
      </div>
    </div>
  );
}
