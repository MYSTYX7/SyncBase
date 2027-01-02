"use client";

// Stops a file that is too large before it is sent.
export default function FileField() {
  return (
    <label className="field grow"><span>Add a file (up to 4 MB)</span>
      <input type="file" name="file" required onChange={(e) => {
        e.target.setCustomValidity((e.target.files?.[0]?.size ?? 0) > 4 * 1024 * 1024 ? "Choose a file of 4 MB or less." : "");
        e.target.reportValidity();
      }} />
    </label>
  );
}
