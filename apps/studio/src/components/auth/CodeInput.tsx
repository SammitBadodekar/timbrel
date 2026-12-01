import { forwardRef, useImperativeHandle, useRef, useState } from "react";

export interface CodeInputHandle {
  focus(): void;
  /** Error treatment: select every digit (whole cells), group ring + halo, shake 4 px once. */
  flagError(): void;
}

/**
 * One real <input> (so paste, autofill and `one-time-code` work natively),
 * drawn as six cells split 3+3. The cells are presentation only.
 */
export const CodeInput = forwardRef<
  CodeInputHandle,
  {
    value: string;
    onChange: (value: string) => void;
    onComplete: (value: string) => void;
    invalid: boolean;
    busy: boolean;
    describedBy?: string;
  }
>(function CodeInput({ value, onChange, onComplete, invalid, busy, describedBy }, ref) {
  const input = useRef<HTMLInputElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [sel, setSel] = useState<[number, number]>([0, 0]);

  const syncSelection = () => {
    const el = input.current;
    if (el) setSel([el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length]);
  };

  useImperativeHandle(ref, () => ({
    focus: () => input.current?.focus(),
    flagError: () => {
      const el = input.current,
        g = group.current;
      if (el) {
        el.focus();
        el.setSelectionRange(0, el.value.length, "backward");
        syncSelection();
      }
      if (g) {
        g.classList.remove("is-shaking");
        void g.offsetWidth; // reflow so the shake replays
        g.classList.add("is-shaking");
      }
    },
  }));

  const [start, end] = sel;
  const allSelected = focused && end - start > 0;
  // With everything selected the group ring is the only focus cue: no caret cell.
  const caret = focused && !allSelected ? Math.min(start, 5) : -1;

  return (
    <div
      ref={group}
      className={`code-group${invalid ? " is-invalid" : ""}${busy ? " is-busy" : ""}${focused ? " is-focused" : ""}${allSelected ? " is-all" : ""}`}
      onAnimationEnd={(e) => e.currentTarget.classList.remove("is-shaking")}
    >
      <input
        ref={input}
        id="sign-in-code"
        className="code-input"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        spellCheck={false}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        readOnly={busy}
        onFocus={() => {
          setFocused(true);
          requestAnimationFrame(syncSelection);
        }}
        onBlur={() => setFocused(false)}
        onSelect={syncSelection}
        onKeyUp={syncSelection}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(digits);
          requestAnimationFrame(syncSelection);
          if (digits.length === 6) onComplete(digits);
        }}
        onPaste={(e) => {
          const digits = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
          if (!digits) return;
          e.preventDefault();
          onChange(digits);
          requestAnimationFrame(() => {
            input.current?.setSelectionRange(digits.length, digits.length);
            syncSelection();
          });
          if (digits.length === 6) onComplete(digits);
        }}
      />
      <div className="code-cells" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="code-cell-wrap">
            {i === 3 && <span className="code-split" />}
            <span
              className={[
                "code-cell",
                value[i] ? "is-filled" : "",
                allSelected && i < value.length ? "is-selected" : "",
                caret === i ? "is-caret" : "",
              ].join(" ")}
            >
              {value[i] ?? ""}
              {caret === i && !value[i] && <i className="code-caret" />}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
});
