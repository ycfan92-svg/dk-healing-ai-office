import * as React from "react";
import { cn } from "@/lib/utils";

const base =
  "w-full rounded-lg border border-border bg-surface px-3 text-sm shadow-xs outline-none transition-colors placeholder:text-muted/70 focus:border-gold focus:ring-2 focus:ring-gold/20 disabled:opacity-60 aria-[invalid=true]:border-danger";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(base, "h-9", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(base, "min-h-20 py-2", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cn(base, "h-9 pr-8 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23888%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_0.6rem_center] bg-no-repeat", className)} {...props}>
    {children}
  </select>
));
Select.displayName = "Select";

export function Label({ className, children, required, ...props }: React.LabelHTMLAttributes<HTMLLabelElement> & { required?: boolean }) {
  return (
    <label className={cn("mb-1.5 block text-xs font-medium text-muted", className)} {...props}>
      {children}
      {required && <span aria-hidden="true" className="ml-0.5 text-danger">*</span>}
    </label>
  );
}

export function Field({ label, required, hint, error, className, children }: { label: React.ReactNode; required?: boolean; hint?: React.ReactNode; error?: string; className?: string; children: React.ReactNode }) {
  // associate the label with its control so screen readers (and tests) can find fields by label
  const autoId = React.useId();
  let control = children;
  let id: string | undefined;
  if (React.isValidElement<{ id?: string }>(children) && typeof children.type !== "symbol") {
    id = children.props.id ?? autoId;
    control = React.cloneElement(children, { id });
  }
  return (
    <div className={className}>
      <Label required={required} htmlFor={id}>{label}</Label>
      {control}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
