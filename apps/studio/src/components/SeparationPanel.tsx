/**
 * Stem picker (boards 03 / 03b, Pen `Knl2Y` / `a6IjAf`). Radix owns the
 * data-state enter/exit animations; picker.css unfolds it from its trigger
 * (250 ms in from 0.96, 150 ms out). Customize expands in place (card-resize,
 * 300 ms: layout first, then the tray's height glides); the header, search and
 * footer stay pinned and only the options list scrolls.
 *
 * Plan & paywall (agent B, lib/billing.ts): the caption reads the plan's vague
 * usage level; a 402 from Separate opens B's paywall over the picker (via
 * `onSeparate` throwing `PaywallError`, or here from a raw 402) and the picker
 * stays open with the selection kept. When the paywall closes, focus returns
 * to Separate (motion spec 05 · "Dismiss paywall").
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { STEM_PRESETS, type StemPreset } from "@core/web";
import {
  MAX_MODAL_STEMS,
  MODAL_DEFAULT_STEMS,
  STEM_LABELS,
  validateModalStems,
  type StemKind,
} from "@core/stems";
import { ChevronDown, ChevronLeft, Search, SlidersHorizontal, X } from "lucide-react";
import type { NewSong } from "../lib/api-types";
import { allowanceError } from "../lib/errors";
import { isPaywallError, openPaywall, usageCopy, usePaywall, usePlan } from "../lib/billing";
import { formatTime } from "../lib/format";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { PresetCards } from "./picker/PresetCards";
import { PickerFooter } from "./picker/PickerFooter";
import { CatalogResults, FamilyRows, type PickerOps } from "./picker/StemChips";
import { SongGlyph } from "./picker/SongGlyph";
import { useFlip } from "./picker/useFlip";
import { useSheetDrag } from "./picker/sheet";
import { hue } from "./picker/hue";
import {
  CATALOG_SIZE,
  matchingPreset,
  overlapsOf,
  replaceWith,
  sortStems,
} from "./picker/model";
import "../assets/screens/picker.css";

interface Props {
  file: File | null;
  metadata: NewSong | null;
  /** @deprecated credits were replaced by the plan; the picker reads `/me` itself. */
  balance?: number;
  onClose: () => void;
  /**
   * Starts the separation. Reject with lib/billing's `PaywallError` once a
   * 402 has opened the paywall (the picker then stays open, selection kept);
   * a raw 402 `ApiError` also works: the picker opens the paywall itself.
   */
  onSeparate: (stems: StemKind[]) => Promise<void>;
}
const DEFAULT_PRESET = matchingPreset(MODAL_DEFAULT_STEMS)?.id ?? STEM_PRESETS[0]!.id;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Free plan: the free song covers 1–6 stems (apps/api · plan_required above that). */
const FREE_SONG_MAX_STEMS = 6;

export default function SeparationPanel({ file, metadata, onClose, onSeparate }: Props) {
  const [stems, setStems] = useState<StemKind[]>([...MODAL_DEFAULT_STEMS]),
    [base, setBase] = useState(DEFAULT_PRESET);
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [browse, setBrowse] = useState(false);
  const [pending, setPending] = useState<StemKind | null>(null),
    [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const title = useRef<HTMLHeadingElement>(null),
    rows = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDivElement | null>(null),
    cta = useRef<HTMLButtonElement>(null),
    focusNext = useRef<StemKind | null>(null),
    heightBefore = useRef<number | null>(null);
  const { plan } = usePlan();
  const sorted = sortStems(stems);
  // Phone: the handle drags the sheet down to dismiss (CSS hides it elsewhere).
  const drag = useSheetDrag(onClose, !busy);
  useFlip(rows, `${sorted.join()}|${pending}|${browse}|${query}|${open}`);

  useEffect(() => {
    setBusy(false);
    setError("");
    setNotice("");
    setPending(null);
    setQuery("");
    setBrowse(false);
    setOpen(false);
  }, [file]);

  // Split / restore: focus lands on the first new chip once the layout settles.
  useLayoutEffect(() => {
    const kind = focusNext.current;
    if (!kind) return;
    focusNext.current = null;
    rows.current?.querySelector<HTMLElement>(`[data-kind="${kind}"]`)?.focus();
  });

  // Customize ↔ collapsed: card-resize. Layout first, then the tray's height
  // glides from the old box (300 ms); rows fade in from 150 ms (CSS).
  useLayoutEffect(() => {
    const node = dialog.current,
      from = heightBefore.current;
    heightBefore.current = null;
    if (!node || from == null || reducedMotion()) return;
    const to = node.offsetHeight;
    if (Math.abs(to - from) < 1) return;
    node.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration: 300,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
  }, [open]);

  // Paywall closed over the picker (selection kept): focus returns to Separate.
  const paywallOpen = usePaywall((s) => s.open);
  const paywallWasOpen = useRef(false);
  useEffect(() => {
    if (paywallOpen) paywallWasOpen.current = true;
    else if (paywallWasOpen.current) {
      paywallWasOpen.current = false;
      if (file) requestAnimationFrame(() => cta.current?.focus());
    }
  }, [paywallOpen, file]);

  const commit = (next: StemKind[], focus?: StemKind) => {
    setError("");
    setPending(null);
    if (next.length > MAX_MODAL_STEMS) {
      setNotice("Twelve parts is a full session. Remove one to make room.");
      return;
    }
    setNotice("");
    if (focus) focusNext.current = focus;
    setStems(sortStems(next));
  };
  const ops: PickerOps = {
    stems: sorted,
    pending,
    commit,
    toggle(kind) {
      if (stems.includes(kind)) commit(stems.filter((k) => k !== kind));
      else if (overlapsOf(stems, kind).length) setPending(kind);
      else commit([...stems, kind]);
    },
    arm: (kind) => setPending(kind),
    replace: (kind) => commit(replaceWith(stems, kind), kind),
  };
  const active = matchingPreset(stems)?.id ?? null;
  const searching = query.trim().length > 0;

  function toggleCustomize() {
    heightBefore.current = dialog.current?.offsetHeight ?? null;
    setOpen(!open);
    setPending(null);
  }
  function pick(preset: StemPreset) {
    setBase(preset.id);
    commit([...preset.stems]);
  }
  async function separate() {
    setError("");
    setBusy(true);
    try {
      await onSeparate(validateModalStems(stems));
      onClose();
    } catch (e) {
      setBusy(false);
      if (isPaywallError(e)) return; // B's paywall is open over us; keep the selection.
      const reason = allowanceError(e);
      if (reason) {
        openPaywall({ origin: "separate", reason });
        return;
      }
      setError((e as Error).message);
    }
  }

  let status: ReactNode = null;
  if (error)
    status = (
      <span className="pk-error" role="alert">
        <span className="pk-bang" aria-hidden="true">
          !
        </span>
        {error}
      </span>
    );
  else if (notice) status = notice;
  else if (!stems.length) status = "Choose at least one part to separate";
  else if (plan?.tier === "free" && plan.freeSongAvailable && stems.length > FREE_SONG_MAX_STEMS)
    status = `Your free song covers up to ${FREE_SONG_MAX_STEMS} stems`;
  // No plan yet (older API or still loading): the common case.
  const caption = plan ? usageCopy(plan) : "Plenty left this month";

  const duration = metadata?.durationSec;
  const summary = sorted.map((k) => STEM_LABELS[k]).join(", ");
  return (
    <Dialog
      open={!!file}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent
        className="stem-dialog pk-dialog"
        data-customize={open || undefined}
        showCloseButton={false}
        ref={(node: HTMLDivElement | null) => {
          dialog.current = node;
          // Unfold from whatever opened the picker. Ref callbacks run before
          // Radix moves focus, so activeElement is still the trigger.
          if (!node || node.dataset.origin) return;
          node.dataset.origin = "1";
          const trigger = document.activeElement;
          if (!trigger || trigger === document.body || node.contains(trigger)) return;
          const t = trigger.getBoundingClientRect(),
            r = node.getBoundingClientRect();
          if (!t.width && !t.height) return;
          const left = r.left + r.width / 2 - node.offsetWidth / 2,
            top = r.top + r.height / 2 - node.offsetHeight / 2;
          node.style.transformOrigin = `${t.left + t.width / 2 - left}px ${t.top + t.height / 2 - top}px`;
        }}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          title.current?.focus();
        }}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="pk-handle" aria-hidden="true" {...drag} />
        <div className="pk-body" inert={busy || undefined}>
          <header className="pk-head">
            <div className="pk-head-main">
              <div className="pk-source">
                <SongGlyph seed={metadata?.filename ?? file?.name ?? "song"} />
                <span className="pk-source-title">{metadata?.title ?? file?.name}</span>
                {duration ? (
                  <>
                    <span className="pk-source-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="pk-source-time tb-mono">{formatTime(duration)}</span>
                  </>
                ) : null}
              </div>
              <DialogTitle ref={title} tabIndex={-1} className="pk-title">
                What do you <em className="tb-display">want to hear?</em>
              </DialogTitle>
              <DialogDescription className="sr-only">
                Start from a preset or customize up to {MAX_MODAL_STEMS} stems. Everything else
                lands in Other at no extra cost.
              </DialogDescription>
            </div>
            <button type="button" className="pk-close" aria-label="Close stem picker" onClick={onClose}>
              <X size={15} />
            </button>
          </header>

          <section className="pk-section pk-start">
            <h3 className="pk-eyebrow">Start from</h3>
            <PresetCards active={active} base={base} compact={open} onPick={pick} />
          </section>

          <section className="pk-section pk-customize" data-open={open || undefined}>
            <div className="pk-panel">
              <button
                type="button"
                className="pk-disclose"
                aria-expanded={open}
                aria-controls="pk-custom-body"
                onClick={toggleCustomize}
              >
                <SlidersHorizontal size={15} aria-hidden="true" className="pk-disclose-icon" />
                <span className="pk-disclose-label">Customize stems</span>
                {!open && (
                  <>
                    <span className="pk-dots" aria-hidden="true">
                      {sorted.slice(0, 8).map((k) => (
                        <span key={k} style={{ background: hue(k) }} />
                      ))}
                    </span>
                    <span className="pk-summary">
                      {summary ? `${summary[0]}${summary.slice(1).toLowerCase()}` : "Nothing selected"}
                      {` · or pick from ${CATALOG_SIZE}`}
                    </span>
                  </>
                )}
                <ChevronDown size={16} className="pk-chevron" aria-hidden="true" />
              </button>
              {open && (
                <div className="pk-custom-body" id="pk-custom-body">
                  <div className="pk-search-row">
                    {browse && !searching && (
                      <button
                        type="button"
                        className="pk-back"
                        onClick={() => {
                          setBrowse(false);
                          setPending(null);
                        }}
                      >
                        <ChevronLeft size={14} aria-hidden="true" />
                        Suggestions
                      </button>
                    )}
                    <label className="pk-search">
                      <Search size={14} aria-hidden="true" />
                      <span className="sr-only">Search instruments</span>
                      <input
                        id="stem-search"
                        type="search"
                        placeholder={`Search ${CATALOG_SIZE} instruments`}
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setPending(null);
                        }}
                      />
                    </label>
                  </div>
                  <div className="pk-results" ref={rows}>
                    {searching || browse ? (
                      <CatalogResults ops={ops} query={query} />
                    ) : (
                      <FamilyRows
                        ops={ops}
                        onBrowse={() => {
                          setBrowse(true);
                          setPending(null);
                        }}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
        <PickerFooter
          ref={cta}
          stems={sorted}
          busy={busy}
          caption={caption}
          status={status}
          onSeparate={() => void separate()}
        />
      </DialogContent>
    </Dialog>
  );
}
