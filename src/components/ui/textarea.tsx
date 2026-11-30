import * as React from "react";

import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, onChange, style, ...props }, ref) => {
    const handleChange = onChange
      ? (e: React.ChangeEvent<HTMLTextAreaElement>) => {
          const v = e.target.value;
          const upper = v.toUpperCase();
          if (upper !== v) {
            e.target.value = upper;
          }
          onChange(e);
        }
      : onChange;
    return (
      <textarea
        onChange={handleChange}
        style={{ textTransform: "uppercase", ...style }}
        className={cn(
          "flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";

export { Textarea };
