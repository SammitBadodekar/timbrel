import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { useSheetDrag } from "./sheet";

export interface SheetOption {
  id: string;
  heading: string;
  detail: string;
  /** Consequence, always visible here: the touch stand-in for hover. */
  cost: string;
  disabled?: boolean;
  onSelect: () => void;
}

/**
 * Phone stand-in for a dropdown: a tray from the bottom edge with a drag
 * handle, one 60 px row per option and a Cancel row above the home indicator.
 * Slides in 300 ms, out 200 ms (picker.css), focus returns to the trigger.
 */
export function ActionSheet({
  open,
  onOpenChange,
  title,
  description,
  options,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  options: SheetOption[];
}) {
  const drag = useSheetDrag(() => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="pk-sheet" showCloseButton={false}>
        <div className="pk-handle" aria-hidden="true" {...drag} />
        <div className="pk-sheet-head">
          <DialogTitle className="pk-sheet-title">{title}</DialogTitle>
          <DialogDescription className="pk-sheet-desc">{description}</DialogDescription>
        </div>
        <div className="pk-sheet-options" role="group" aria-label={title}>
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              className="pk-sheet-option"
              // aria-disabled keeps the row focusable and explains itself.
              aria-disabled={option.disabled || undefined}
              onClick={() => {
                if (option.disabled) return;
                option.onSelect();
                onOpenChange(false);
              }}
            >
              <span className="pk-sheet-option-head">
                {option.heading}
                <span>{option.detail}</span>
              </span>
              <span className="pk-sheet-cost tb-mono">{option.cost}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="pk-sheet-cancel"
          onClick={() => onOpenChange(false)}
        >
          Cancel
        </button>
      </DialogContent>
    </Dialog>
  );
}
