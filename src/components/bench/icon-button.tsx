import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function IconButton({
  label,
  shortcut,
  children,
  active,
  side,
  variant = "ghost",
  size = "icon-sm",
  className,
  ...props
}: { label: string; shortcut?: string; children: ReactNode; /** For toggles: on or off. */ active?: boolean; side?: "top" | "right" | "bottom" | "left" } & Omit<ComponentProps<typeof Button>, "children">) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          aria-label={label}
          aria-pressed={active}
          className={cn(active && "bg-white/14 text-white", className)}
          {...props}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>
        {label}
        {shortcut ? <kbd className="ml-1 font-sans text-white/55">{shortcut}</kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}
