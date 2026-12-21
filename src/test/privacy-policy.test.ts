import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The hosted privacy policy (docs/privacy.md, published via GitHub Pages at
 * https://shakibdshy.github.io/Kairos-Pomodoro/privacy) must say exactly what
 * the in-repo PRIVACY.md says: two copies that drift make one of them a lie,
 * and Play's Data Safety review reads the hosted one while users read the
 * in-app claims.
 */
function privacyPolicy(): string {
  return readFileSync(path.resolve(process.cwd(), "PRIVACY.md"), "utf8");
}

function hostedPrivacyPolicy(): string {
  const raw = readFileSync(
    path.resolve(process.cwd(), "docs", "privacy.md"),
    "utf8",
  );
  // Strip the Jekyll front matter that only exists for GitHub Pages. Accept
  // CRLF too: a Windows/autocrlf checkout must not fail the identity check.
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n\r?\n/, "");
}

describe("privacy policy", () => {
  it("hosted copy is identical to PRIVACY.md", () => {
    expect(hostedPrivacyPolicy()).toBe(privacyPolicy());
  });

  it("covers both platforms without desktop-only claims", () => {
    const policy = privacyPolicy();
    expect(policy).toMatch(/Android/);
    expect(policy).toMatch(/zero network requests/i);
    // The old policy called the app a "desktop application" and promised an
    // update-check toggle to everyone — both false on Android.
    expect(policy).not.toMatch(/local-first desktop application/);
    expect(policy).toMatch(
      /Android.*app performs no update check|no update check of any kind/s,
    );
  });

  it("states the Data Safety answers the Play listing will make", () => {
    const policy = privacyPolicy();
    expect(policy).toMatch(/No analytics or telemetry services/);
    expect(policy).toMatch(/No advertising/);
    expect(policy).toMatch(/No user accounts or sign-in/);
    expect(policy).toMatch(
      /stored \*\*locally on your device\*\* using SQLite/,
    );
  });
});
