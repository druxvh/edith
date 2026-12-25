import * as React from "react"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-7 w-full min-w-0 px-2 text-base md:text-sm rounded-md border border-input bg-field text-foreground transition-colors outline-none placeholder:text-[#747474] hover:border-[#565656] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-45 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Input }
