import * as React from "react";

import { cn } from "@/lib/utils";

// Types that should NOT be auto-uppercased
const NO_UPPER_TYPES = new Set([
  "password",
  "email",
  "date",
  "time",
  "datetime-local",
  "month",
  "week",
  "file",
  "color",
  "range",
  "checkbox",
  "radio",
  "url",
]);

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, onChange, style, ...props }, ref) => {
    const shouldUpper = !NO_UPPER_TYPES.has(type ?? "text");
    const handleChange = shouldUpper && onChange
      ? (e: React.ChangeEvent<HTMLInputElement>) => {
          const v = e.target.value;
          const upper = v.toUpperCase();
          if (upper !== v) {
            e.target.value = upper;
          }
          onChange(e);
        }
      : onChange;
    return (
      <input
        type={type}
        onChange={handleChange}
        style={shouldUpper ? { textTransform: "uppercase", ...style } : style}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
