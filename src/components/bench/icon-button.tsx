import type { ComponentProps, ReactNode } from "react";
import { useKeys, type ActionId } from "@/components/studio/shortcuts";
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
}: { label: string; /** Shows the keys that do the same, whatever they are set to. */ shortcut?: ActionId; children: ReactNode; /** For toggles: on or off. */ active?: boolean; side?: "top" | "right" | "bottom" | "left" } & Omit<ComponentProps<typeof Button>, "children">) {
  const keys = useKeys(shortcut);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          aria-label={label}
          aria-pressed={active}
          aria-keyshortcuts={keys.aria}
          className={cn(active && "bg-white/14 text-white", className)}
          {...props}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>
        {label}
        {keys.shown ? <kbd className="ml-1 font-sans text-white/55">{keys.shown}</kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}
