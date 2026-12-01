import { useId, useRef, useState } from "react";
import {
  AudioLines,
  ChevronRight,
  FolderOpen,
  Link2,
  LoaderCircle,
  Plus,
} from "lucide-react";

/**
 * Add band (board 02): dashed drop zone + inline Spotify field. The page is
 * the real drop target; this zone mirrors it (edge goes solid on drag-over).
 */
export function DropZone({
  dragging,
  reading,
  onBrowse,
  large,
}: {
  dragging: boolean;
  reading: boolean;
  onBrowse: () => void;
  large?: boolean;
}) {
  return (
    <div
      className="lib-drop"
      data-dragging={dragging || undefined}
      data-large={large || undefined}
    >
      <span className="lib-drop-glyph" aria-hidden="true">
        <AudioLines size={18} strokeWidth={1.75} />
      </span>
      <p className="lib-drop-copy">
        <span className="lib-drop-title" aria-live="polite">
          {reading
            ? "Reading your song…"
            : dragging
              ? "Release to add"
              : "Drop a song"}
        </span>
        <span className="lib-drop-formats">
          MP3, WAV, FLAC or M4A · up to 10 min
        </span>
      </p>
      <button
        type="button"
        className="lib-btn lib-btn-outline lib-drop-browse"
        onClick={onBrowse}
        disabled={reading}
      >
        <FolderOpen size={14} strokeWidth={1.75} />
        Browse files
      </button>
    </div>
  );
}

/**
 * Inline "Paste a Spotify track link" field with Import inside. Validates in
 * place: a spinner sits in the field while the link is looked up; on success
 * the row joins the job strip and the field clears.
 */
export function LinkField({
  onImport,
}: {
  onImport: (url: string) => Promise<void>;
}) {
  const [value, setValue] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    id = useId();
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
      setValue("");
    } catch (err) {
      setError((err as Error).message || "We couldn’t start the import.");
      input.current?.select();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="lib-linkfield"
      data-busy={busy || undefined}
      data-invalid={!!error || undefined}
      onSubmit={(e) => void submit(e)}
      noValidate
    >
      <label htmlFor={`${id}-url`} className="sr-only">
        Spotify track link
      </label>
      {busy ? (
        <LoaderCircle size={16} className="lib-spin lib-linkfield-icon" aria-hidden="true" />
      ) : (
        <Link2 size={16} strokeWidth={1.75} className="lib-linkfield-icon" aria-hidden="true" />
      )}
      <input
        ref={input}
        id={`${id}-url`}
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={busy ? "Checking link…" : "Paste a Spotify track link"}
        value={value}
        readOnly={busy}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError("");
        }}
      />
      <button
        type="submit"
        className="lib-linkfield-import"
        disabled={busy || !value.trim()}
      >
        Import
      </button>
      {error && (
        <p id={`${id}-err`} className="lib-linkfield-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** Phone replacement for the drop tile (library.css shows it below 640 px). */
export function AddSongRow({
  reading,
  onBrowse,
  onPasteLink,
}: {
  reading: boolean;
  onBrowse: () => void;
  /** Shown when link import is on: a 44 px+ companion button in the row. */
  onPasteLink?: () => void;
}) {
  const row = (
    <button
      type="button"
      className="lib-addrow"
      onClick={onBrowse}
      disabled={reading}
    >
      <span className="lib-addrow-icon" aria-hidden="true">
        <Plus size={18} strokeWidth={2} />
      </span>
      <span className="lib-addrow-text">
        <span className="lib-addrow-title">
          {reading ? "Reading your song…" : "Add a song"}
        </span>
        <span className="lib-addrow-formats">
          MP3 · WAV · FLAC · M4A · up to 10 min
        </span>
      </span>
      <ChevronRight
        size={16}
        className="lib-addrow-chevron"
        aria-hidden="true"
      />
    </button>
  );
  if (!onPasteLink) return row;
  return (
    <div className="lib-addrow-group">
      {row}
      <button
        type="button"
        className="lib-addrow-link"
        aria-label="Paste a Spotify link"
        onClick={onPasteLink}
      >
        <Link2 size={18} strokeWidth={2} aria-hidden="true" />
        Spotify link
      </button>
    </div>
  );
}
