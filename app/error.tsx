"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="plain">
      <h1>That didn&apos;t work</h1>
      <p className="muted">Nothing may have been saved. Check your connection and permissions, then try again.</p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
