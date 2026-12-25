"use client";

import { ContextMenu as Primitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const surface = "z-50 min-w-52 rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-2xl ring-1 ring-white/12 outline-none";
const row = "flex h-7.5 items-center gap-2 rounded-md px-2 outline-none data-disabled:opacity-40 data-highlighted:bg-white/12 data-highlighted:text-white [&_svg]:size-3.5 [&_svg]:text-muted-foreground";

export const ContextMenu = Primitive.Root;
export const ContextMenuTrigger = Primitive.Trigger;
export const ContextMenuContent = ({ className, ...props }: ComponentProps<typeof Primitive.Content>) => (
  <Primitive.Portal><Primitive.Content className={cn(surface, className)} {...props} /></Primitive.Portal>
);
export const ContextMenuItem = ({ children, shortcut, ...props }: Omit<ComponentProps<typeof Primitive.Item>, "className"> & { shortcut?: string }) => (
  <Primitive.Item className={row} {...props}>
    <span className="flex flex-1 items-center gap-2">{children}</span>
    {shortcut ? <kbd className="font-sans text-xs opacity-55">{shortcut}</kbd> : null}
  </Primitive.Item>
);
export const ContextMenuSeparator = () => <Primitive.Separator className="my-1 h-px bg-line" />;
export const ContextMenuSub = ({ label, children }: { label: string; children: ReactNode }) => (
  <Primitive.Sub>
    <Primitive.SubTrigger className={cn(row, "after:ml-auto after:text-xs after:content-['›']")}>{label}</Primitive.SubTrigger>
    <Primitive.Portal><Primitive.SubContent className={surface}>{children}</Primitive.SubContent></Primitive.Portal>
  </Primitive.Sub>
);
