/**
 * The ⋯ menu that holds the top-bar actions that don't fit: Zoom and Share on
 * tablets; Zoom, Lyrics, Share and Export on phones. Opens from its trigger
 * (250 ms in, 150 ms out); items are 44 px tall for touch.
 */
import { useEffect, useRef, useState } from "react";
import { DropdownMenu } from "radix-ui";
import { Check, Clapperboard, Download, Link2, MoreHorizontal, TextQuote } from "lucide-react";
import type { ZoomMode } from "./view";
import "../../assets/screens/mixer.css";
import { track } from "../../lib/analytics";

export function MoreMenu({
  mode,
  canLoop,
  windowLabel,
  onZoom,
  lyrics,
  onExport,
  onShort,
  exportDisabled,
}: {
  mode: ZoomMode;
  canLoop: boolean;
  /** Label for the windowed zoom ("16 bars"); omitted where it isn't offered. */
  windowLabel?: string;
  onZoom: (m: ZoomMode) => void;
  /** Lyrics toggle, only when it isn't in the top bar. */
  lyrics?: { open: boolean; toggle: () => void };
  onExport?: () => void;
  onShort?: () => void;
  exportDisabled?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [copied, setCopied] = useState(false),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenu.Trigger className="mx-icon-btn" aria-label="More actions">
        <MoreHorizontal size={20} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="mx-menu"
          align="end"
          sideOffset={6}
          collisionPadding={12}
        >
          <DropdownMenu.Label className="mx-menu-label">Zoom</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={mode}
            onValueChange={(v) => onZoom(v as ZoomMode)}
          >
            {windowLabel && (
              <DropdownMenu.RadioItem className="mx-menu-item" value="bars">
                {windowLabel}
                <DropdownMenu.ItemIndicator className="mx-menu-check">
                  <Check size={15} />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            )}
            <DropdownMenu.RadioItem className="mx-menu-item" value="song">
              Full song
              <DropdownMenu.ItemIndicator className="mx-menu-check">
                <Check size={15} />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem
              className="mx-menu-item"
              value="loop"
              disabled={!canLoop}
            >
              <span className="mx-menu-text">
                Fit loop
                {!canLoop && <small>Tap a section to make a loop</small>}
              </span>
              <DropdownMenu.ItemIndicator className="mx-menu-check">
                <Check size={15} />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="mx-menu-sep" />
          {lyrics && (
            <DropdownMenu.CheckboxItem
              className="mx-menu-item"
              checked={lyrics.open}
              onCheckedChange={lyrics.toggle}
            >
              <TextQuote size={16} />
              Lyrics
              <DropdownMenu.ItemIndicator className="mx-menu-check">
                <Check size={15} />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.CheckboxItem>
          )}
          <DropdownMenu.Item
            className="mx-menu-item"
            onSelect={(e) => {
              e.preventDefault();
              track("share_link_copied", { from: "more_menu" });
              void navigator.clipboard?.writeText(window.location.href).then(() => {
                setCopied(true);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => {
                  setCopied(false);
                  setOpen(false);
                }, 1200);
              });
            }}
          >
            <Link2 size={16} />
            <span className="t-text-swap">{copied ? "Link copied" : "Share link"}</span>
          </DropdownMenu.Item>
          {onExport && (
            <DropdownMenu.Item
              className="mx-menu-item"
              disabled={exportDisabled}
              onSelect={onExport}
            >
              <Download size={16} />
              Export stems
            </DropdownMenu.Item>
          )}
          {onShort && (
            <DropdownMenu.Item
              className="mx-menu-item"
              disabled={exportDisabled}
              onSelect={onShort}
            >
              <Clapperboard size={16} />
              Export as Short
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
