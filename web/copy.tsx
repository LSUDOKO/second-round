import { useEffect, useState } from "react";

/** Copies a text, and says so for a moment. Screen readers hear it too. */
export function Copy({ text, label = "Copy it" }: { text: string; label?: string }) {
  const [state, setState] = useState<"" | "Copied" | "Could not copy. Select it instead.">("");
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(""), 4000);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <button
      type="button"
      className="second"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setState("Copied"),
          () => setState("Could not copy. Select it instead."),
        )
      }
    >
      <span aria-live="polite">{state || label}</span>
    </button>
  );
}
