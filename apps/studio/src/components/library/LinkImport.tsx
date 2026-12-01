import { useEffect, useId, useRef, useState } from "react";
import { Link2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { SheetHandle } from "./SheetHandle";
import "../../assets/screens/link-import.css";

/** Spotify web/short links and spotify: URIs (the API validates for real). */
export const looksLikeSpotifyLink = (text: string) =>
  /(?:^|\s|\/\/)(?:open\.spotify\.com\/|spotify(?:\.app)?\.link\/)|spotify:[a-z]+:/i.test(
    text,
  );
export const looksLikeUrl = (text: string) =>
  /^\s*https?:\/\/\S+\s*$/i.test(text);

/**
 * Small form in a dialog (a bottom sheet on phone). One field, one primary.
 * `onImport` throws with a user-facing message on rejection.
 */
export function LinkImportDialog({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (url: string) => Promise<void>;
}) {
  const [value, setValue] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    errorId = useId();
  useEffect(() => {
    if (!open) {
      setValue("");
      setError("");
      setBusy(false);
    }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const url = value.trim();
    if (!url) {
      setError("Paste a Spotify song link.");
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onImport(url);
      onOpenChange(false);
    } catch (err) {
      setError((err as Error).message || "We couldn’t start the import.");
      input.current?.select();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent
        className="tb-dialog lib-link-dialog"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          input.current?.focus();
        }}
      >
        <SheetHandle onDismiss={() => !busy && onOpenChange(false)} />
        <DialogHeader>
          <span className="tb-dialog-icon">
            <Link2 size={18} />
          </span>
          <DialogTitle>Import from Spotify</DialogTitle>
          <DialogDescription>
            Paste a link to one song. We find a matching recording and add it to
            your library, ready for stems.
          </DialogDescription>
        </DialogHeader>
        <form
          className="lib-link-form"
          onSubmit={(e) => void submit(e)}
          noValidate
        >
          <label className="lib-link-label" htmlFor={`${errorId}-input`}>
            Spotify song link
          </label>
          <input
            ref={input}
            id={`${errorId}-input`}
            className="lib-link-input"
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="https://open.spotify.com/track/…"
            value={value}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError("");
            }}
          />
          <p
            id={errorId}
            className="lib-link-error"
            role="alert"
            aria-live="polite"
          >
            {error}
          </p>
          <div className="tb-dialog-actions">
            <button
              type="button"
              className="lib-btn lib-btn-secondary"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="lib-btn lib-btn-primary"
              disabled={busy}
            >
              {busy ? "Importing…" : "Import song"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
