import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function IconButton({
  label,
  shortcut,
  children,
  variant = "ghost",
  size = "icon-sm",
  ...props
}: { label: string; shortcut?: string; children: ReactNode } & Omit<ComponentProps<typeof Button>, "children">) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant={variant} size={size} aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut ? <kbd className="ml-1.5 font-sans opacity-60">{shortcut}</kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}
