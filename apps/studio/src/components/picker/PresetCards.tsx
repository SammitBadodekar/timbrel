import type { CSSProperties } from "react";
import { STEM_PRESETS, songsFor, type StemPreset } from "@core/web";
import { Check } from "lucide-react";
import { hue } from "./hue";
import { presetSummary, songs } from "./model";

/**
 * "Start from" (board 03 / 03b). Collapsed picker: cards with the preset's
 * stem strip, what it includes and its usage. With Customize open the same
 * choices shrink to pills. The selected preset gets a 2 px outline and a
 * check; once the stems differ from it, it reads "Band · modified".
 */
export function PresetCards({
  active,
  base,
  compact,
  onPick,
}: {
  /** Preset whose stems exactly match the selection. */
  active: string | null;
  /** Preset the current custom selection started from. */
  base: string;
  /** Pills instead of cards (Customize open). */
  compact: boolean;
  onPick: (preset: StemPreset) => void;
}) {
  const selected = active ?? base;
  return (
    <div
      className={compact ? "pk-presets is-pills" : "pk-presets"}
      role="group"
      aria-label="Start from a preset"
    >
      {STEM_PRESETS.map((preset) => {
        const on = selected === preset.id;
        const modified = on && !active;
        const name = modified ? `${preset.label} · modified` : preset.label;
        const cost = songsFor(preset.stems.length);
        return (
          <button
            key={preset.id}
            type="button"
            className="pk-preset"
            aria-pressed={active === preset.id}
            data-selected={on || undefined}
            aria-description={`${presetSummary(preset.stems)}. Counts as ${songs(cost)}.`}
            onClick={() => onPick(preset)}
          >
            {!compact && (
              <span className="pk-strip" aria-hidden="true">
                {preset.stems.map((kind) => (
                  <span key={kind} style={{ "--hue": hue(kind) } as CSSProperties} />
                ))}
              </span>
            )}
            <span className="pk-preset-title">
              <span className="pk-preset-name">{name}</span>
              {on && (
                <span className="pk-preset-check" aria-hidden="true">
                  <Check size={10} strokeWidth={3} />
                </span>
              )}
            </span>
            {!compact && (
              <>
                <span className="pk-preset-desc">{presetSummary(preset.stems)}</span>
                <span className="pk-preset-usage" data-emphasis={cost > 1 || undefined}>
                  Counts as {songs(cost)}
                </span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
