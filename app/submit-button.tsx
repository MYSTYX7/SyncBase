"use client";
import { useFormStatus } from "react-dom";

// Disabled while its form is being saved, so a double click cannot create two of anything.
export default function SubmitButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending, data } = useFormStatus();
  const mine = pending && (!props.name || data?.get(props.name) === props.value);
  return <button {...props} disabled={pending}>{mine ? "Saving…" : children}</button>;
}
