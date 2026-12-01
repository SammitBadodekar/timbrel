/** Shared Radix primitives own the data-state enter/exit animations. */
import type { ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
export function Hint({
  label,
  shortcut,
  children,
}: {
  label: string;
  shortcut?: string;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>
        <span>{label}</span>
        {shortcut && <kbd className="ml-2 opacity-60">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}
