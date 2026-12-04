import type { ComponentProps } from "react";
import { TimeInput as TimeInputPrimitive } from "@ui-sdk/react/time-input";
import { cn } from "cn";

function TimeInput({
  className,
  ...props
}: ComponentProps<typeof TimeInputPrimitive>) {
  return (
    <TimeInputPrimitive
      className={cn("ui-input ui-time-input", className)}
      {...props}
    />
  );
}

export { TimeInput };
