"use client";

// Applies a filter as soon as a dropdown changes. Enter applies the search box.
export default function FilterForm({ children }: { children: React.ReactNode }) {
  return (
    <form method="get" className="toolbar"
      onChange={(e) => (e.target as HTMLElement).tagName === "SELECT" && e.currentTarget.requestSubmit()}>
      {children}
    </form>
  );
}
