import type { MouseEvent } from "react";

/**
 * Keyboard-first escape hatch past the persistent navigation. Uses a click
 * handler instead of relying on the raw fragment so HashRouter routes keep
 * working; focus moves to the main landmark without changing the URL.
 */
export function SkipToMainLink() {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const main = document.getElementById("main-content");
    if (!main) return;
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: "start" });
  };

  return (
    // biome-ignore lint/a11y/useValidAnchor: HashRouter owns the URL hash; the click handler moves focus to the main landmark.
    <a href="#main-content" className="kairos-skip-link" onClick={handleClick}>
      Skip to main content
    </a>
  );
}
