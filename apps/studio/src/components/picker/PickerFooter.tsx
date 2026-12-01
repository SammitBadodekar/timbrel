import { forwardRef, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { MAX_MODAL_STEMS, type StemKind } from "@core/stems";
import { LoaderCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import { NumberPop } from "../NumberPop";
import { hue } from "./hue";
import { priceFor } from "./model";

const TIER = 6;

/**
 * Footer (board 03): "Other · included" (hatched, its one explanation in a
 * tooltip), the 1–6 / 7–12 segment meter with the price step between them,
 * one allowance caption, and the CTA carrying the cost:
 * "Separate 5 stems · 1 song". The cost is said once, on the CTA.
 */
export const PickerFooter = forwardRef<
  HTMLButtonElement,
  {
    stems: StemKind[];
    busy: boolean;
    /** Allowance caption: "Plenty left this month" (never a number). */
    caption: ReactNode;
    /** Notice or error; replaces the caption in the same slot. */
    status: ReactNode;
    onSeparate: () => void;
  }
>(function PickerFooter({ stems, busy, caption, status, onSeparate }, ref) {
  const count = stems.length,
    price = priceFor(count) ?? 0;
  const meter = useRef<HTMLDivElement>(null),
    tier = useRef(price);
  // Number pop-in already bounces; crossing a tier also nudges the price step.
  useLayoutEffect(() => {
    const crossed = tier.current !== price && tier.current && price;
    tier.current = price;
    if (!crossed || !meter.current || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    meter.current
      .querySelector(".pk-step")
      ?.animate([{ transform: "scaleY(1.5)" }, { transform: "scaleY(1)" }], {
        duration: 500,
        easing: "cubic-bezier(0.34, 1.45, 0.64, 1)",
      });
  }, [price]);
  const seg = (i: number) => (
    <span
      key={i}
      className="pk-seg"
      data-on={i < count || undefined}
      style={i < count ? ({ "--hue": hue(stems[i]!) } as CSSProperties) : undefined}
    />
  );
  return (
    <footer className="pk-footer">
      <div className="pk-meter-block">
        <div
          ref={meter}
          className="pk-meter"
          role="meter"
          aria-label="Stems selected"
          aria-valuemin={0}
          aria-valuemax={MAX_MODAL_STEMS}
          aria-valuenow={count}
          aria-valuetext={`${count} of ${MAX_MODAL_STEMS} stems, plus Other`}
        >
          <div className="pk-other">
            <span className="pk-tier-label">Other · included</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className="pk-other-seg"
                  tabIndex={0}
                  aria-label="Other contains the rest of the mix."
                />
              </TooltipTrigger>
              <TooltipContent side="top" className="pk-tip">
                Other contains the rest of the mix.
              </TooltipContent>
            </Tooltip>
          </div>
          <div className="pk-tier" data-on={(count >= 1 && count <= TIER) || undefined}>
            <span className="pk-tier-label">1–6 stems · counts as 1 song</span>
            <span className="pk-segs">{Array.from({ length: TIER }, (_, i) => seg(i))}</span>
          </div>
          <span className="pk-step" aria-hidden="true" />
          <div className="pk-tier" data-on={count > TIER || undefined}>
            <span className="pk-tier-label">7–12 stems · counts as 2 songs</span>
            <span className="pk-segs">
              {Array.from({ length: MAX_MODAL_STEMS - TIER }, (_, i) => seg(i + TIER))}
            </span>
          </div>
        </div>
        <p className="pk-status" aria-live="polite">
          {status ?? caption}
        </p>
      </div>
      <button
        ref={ref}
        type="button"
        className="pk-cta"
        data-busy={busy || undefined}
        disabled={busy || !count}
        onClick={onSeparate}
      >
        {busy ? (
          <>
            <LoaderCircle className="spin pk-spinner" size={16} aria-hidden="true" />
            <span className="pk-cta-label">Separating…</span>
          </>
        ) : count ? (
          <span className="pk-cta-label">
            Separate <NumberPop value={count} /> {count === 1 ? "stem" : "stems"} ·{" "}
            <NumberPop value={price} /> {price === 1 ? "song" : "songs"}
          </span>
        ) : (
          <span className="pk-cta-label">Choose a stem</span>
        )}
      </button>
    </footer>
  );
});
