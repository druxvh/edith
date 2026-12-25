import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-14 w-full px-2 py-1.5 text-base md:text-sm rounded-md border border-input bg-field text-foreground transition-colors outline-none placeholder:text-[#747474] hover:border-[#565656] focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-45 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
