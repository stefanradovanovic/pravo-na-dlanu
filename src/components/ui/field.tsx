import type { ComponentProps } from "react";
import {
  Field as FieldPrimitive,
  FieldDescription as FieldDescriptionPrimitive,
  FieldLabel as FieldLabelPrimitive,
} from "@ui-sdk/react/field";
import { cn } from "cn";

function Field({ className, ...props }: ComponentProps<typeof FieldPrimitive>) {
  return <FieldPrimitive className={cn("ui-field", className)} {...props} />;
}

function FieldLabel({
  className,
  ...props
}: ComponentProps<typeof FieldLabelPrimitive>) {
  return (
    <FieldLabelPrimitive
      className={cn("ui-field-label", className)}
      {...props}
    />
  );
}

function FieldDescription({
  className,
  ...props
}: ComponentProps<typeof FieldDescriptionPrimitive>) {
  return (
    <FieldDescriptionPrimitive
      className={cn("ui-field-description", className)}
      {...props}
    />
  );
}

export { Field, FieldDescription, FieldLabel };
