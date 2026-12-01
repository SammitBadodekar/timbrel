import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";

export interface ToastData {
  key: number;
  songId: string;
  title: string;
  /** Replaces "View song" (e.g. "Choose stems" after a link import). */
  action?: { label: string; run: () => void };
}

const LIFETIME = 6000;

/** transitions.dev "toast": 350 ms in (16 px, 0.97), lifetime border counts down. */
export function ReadyToast({
  toast,
  onDismiss,
}: {
  toast: ToastData | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(onDismiss, LIFETIME);
    return () => window.clearTimeout(t);
  }, [toast, onDismiss]);
  // Portalled: the page section animates transform, which would trap `fixed`.
  return createPortal(
    <div className="lib-toast-region" role="status" aria-live="polite">
      {toast && (
        <div
          key={toast.key}
          className="lib-toast"
          style={{ "--life": `${LIFETIME}ms` } as React.CSSProperties}
        >
          <span className="lib-toast-life" aria-hidden="true" />
          <p>
            <strong>{toast.title}</strong>
            <span> is ready</span>
          </p>
          {toast.action ? (
            <button
              type="button"
              className="lib-toast-link"
              onClick={() => {
                onDismiss();
                toast.action!.run();
              }}
            >
              {toast.action.label}
            </button>
          ) : (
            <Link
              to="/songs/$songId"
              params={{ songId: toast.songId }}
              className="lib-toast-link"
              onClick={onDismiss}
            >
              View song
            </Link>
          )}
          <button
            type="button"
            className="lib-icon-btn"
            aria-label="Dismiss"
            onClick={onDismiss}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
