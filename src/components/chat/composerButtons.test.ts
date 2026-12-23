import { describe, expect, it } from "vitest";
import { composerButtonClasses } from "./composerButtons";

const ICON = "h-8 w-8 p-0 cursor-pointer";

/** The classes without a `max-md:` prefix: what a computer (the `md` width and up) gets. */
const computer = (classes: string) => classes.split(/\s+/).filter((c) => !c.startsWith("max-md:"));

describe("composerButtonClasses", () => {
  it("flag off: 32 px icons, for every button", () => {
    const off = composerButtonClasses(false);
    expect(off.quiet).toBe(ICON);
    expect(off.filled).toBe(ICON);
  });

  it("flag on, on a computer: the same 32 px icons, no fill", () => {
    const on = composerButtonClasses(true);
    for (const classes of [on.quiet, on.filled]) {
      expect(computer(classes).join(" ")).toBe(ICON);
    }
  });

  it("flag on, on a phone: 44 px icon squares, Attach and Control Panel flat, Send the one filled control", () => {
    const on = composerButtonClasses(true);
    for (const classes of [on.quiet, on.filled]) {
      expect(classes).toContain("max-md:h-[44px]");
    }
    expect(on.quiet).toContain("max-md:w-[44px]");
    expect(on.filled).toContain("max-md:w-[44px]");
    // Dark: the highlight at 40 % on the quiet ones; light: the Silver tint (highlight token).
    expect(on.quiet).toContain("max-md:bg-highlight/40");
    expect(on.quiet).toContain("max-md:in-data-[theme=light]:bg-highlight");
    // Send: highlight in dark, Deep Space (cta) in light, muted when disabled.
    expect(on.filled).toContain("max-md:bg-highlight");
    expect(on.filled).toContain("max-md:in-data-[theme=light]:bg-cta");
    expect(on.filled).toContain("max-md:disabled:opacity-35");
    // No border on any of them.
    expect(on.quiet + on.filled).not.toContain("border");
  });
});
