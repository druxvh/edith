import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/** Pills commit to something. Everything else is a quiet square-cornered control. */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-panel disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "rounded-full bg-primary text-primary-foreground hover:bg-white active:bg-[#d9d9de]",
        outline: "rounded-full border border-[#3b3b41] bg-transparent text-foreground hover:border-[#5e5e66] hover:bg-white/5",
        secondary: "rounded-md bg-secondary text-foreground hover:bg-[#303036] aria-expanded:bg-[#303036]",
        ghost: "rounded-md text-foreground/85 hover:bg-white/10 hover:text-foreground aria-expanded:bg-white/10",
        destructive: "rounded-full bg-[#b3362d] text-white hover:bg-[#c8443a]",
        link: "text-value underline-offset-4 hover:underline",
      },
      size: {
        default: "h-8 px-4 text-sm",
        xs: "h-6 px-2 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-7 px-3 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 px-6 text-[0.9375rem]",
        icon: "size-8",
        "icon-xs": "size-5 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-7",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button"
  return <Comp data-slot="button" data-variant={variant} data-size={size} className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
