import type { ComponentProps } from "react";
import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea";
import { cn } from "cn";

function Textarea({
  className,
  ...props
}: ComponentProps<typeof TextareaPrimitive>) {
  return <TextareaPrimitive className={cn("ui-input", className)} {...props} />;
}

export { Textarea };
