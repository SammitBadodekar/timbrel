/**
 * @deprecated Credits were replaced by the subscription. Kept so older imports
 * (the picker's "Top up") keep compiling: opening it opens the paywall.
 */
import { useEffect } from "react";
import { openPaywall } from "../lib/billing";

export function CreditsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  needed?: number;
}) {
  useEffect(() => {
    if (!open) return;
    openPaywall({ origin: "upgrade" });
    onOpenChange(false);
  }, [open, onOpenChange]);
  return null;
}
