/**
 * Bottom sheet for the mixer on phones and tablets (family-values: trays,
 * not full-screen jumps). Radix Dialog owns focus, Escape and the backdrop;
 * the sheet slides in over 300 ms and out over 200 ms (smooth-out), has a
 * 24 px top radius, a drag handle (drag down to dismiss) and keeps its last
 * row above the home indicator.
 */
import { useRef, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import "../../assets/screens/mixer.css";

export function Sheet({
  open,
  onOpenChange,
  title,
  lead,
  children,
  className = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** Decoration before the title (e.g. the stem's hue dot). */
  lead?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const content = useRef<HTMLDivElement>(null),
    drag = useRef<{ y: number; id: number; dy: number } | null>(null);
  const settle = () => {
    const el = content.current;
    if (!el) return;
    el.style.transition = "";
    el.style.transform = "";
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="mx-sheet-overlay" />
        <Dialog.Content
          ref={content}
          className={`mx-sheet ${className}`}
          aria-describedby={undefined}
          onCloseAutoFocus={settle}
        >
          <div
            className="mx-sheet-grip"
            aria-hidden="true"
            onPointerDown={(e) => {
              drag.current = { y: e.clientY, id: e.pointerId, dy: 0 };
              e.currentTarget.setPointerCapture(e.pointerId);
              if (content.current) content.current.style.transition = "none";
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId || !content.current) return;
              d.dy = Math.max(0, e.clientY - d.y);
              content.current.style.transform = `translateY(${d.dy}px)`;
            }}
            onPointerUp={() => {
              const d = drag.current;
              drag.current = null;
              if (d && d.dy > 72) onOpenChange(false);
              else if (content.current) {
                content.current.style.transition = "transform 200ms var(--mx-ease)";
                content.current.style.transform = "";
              }
            }}
            onPointerCancel={() => {
              drag.current = null;
              settle();
            }}
          >
            <span />
          </div>
          <header className="mx-sheet-head">
            {lead}
            <Dialog.Title className="mx-sheet-title">{title}</Dialog.Title>
            <Dialog.Close className="mx-sheet-close" aria-label="Close">
              <X size={18} />
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
