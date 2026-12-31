"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

/** The bar on every working screen. The wordmark always leads Home. */
export function TopBar({ left, center, right, className }: { left?: ReactNode; center?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <header className={cn("grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)_auto] sm:grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 px-3", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <Link href="/home" aria-label="Edith home" title="Home" className="flex h-8 shrink-0 items-center rounded-md px-1.5 text-white outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"><Logo className="h-[22px]" /></Link>
        {left}
      </div>
      <div className="min-w-0 text-center">{center}</div>
      <div className="flex items-center justify-end gap-0.5">{right}</div>
    </header>
  );
}
