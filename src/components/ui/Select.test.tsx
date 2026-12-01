/**
 * @vitest-environment jsdom
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, vi, it } from "vitest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";

// The item-aligned layout scrolls the chosen item into view, jsdom has no such method.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const content = (position?: "popper" | "item-aligned") => {
  const { container } = render(
    <Select open value="a">
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectContent portalled={false} position={position}>
        <SelectItem value="a">A</SelectItem>
      </SelectContent>
    </Select>,
  );
  return container.querySelector('[data-slot="select-content"]') as HTMLElement;
};

describe("SelectContent height", () => {
  it("caps a popper menu to the smaller of 400px and the available height", () => {
    const menu = content();
    expect(menu.className).toContain(
      "max-h-[min(400px,var(--radix-select-content-available-height))]",
    );
    expect(menu.className).not.toContain("max-h-[400px]");
  });

  it("keeps the fixed 400px cap when item-aligned", () => {
    const menu = content("item-aligned");
    expect(menu.className).toContain("max-h-[400px]");
    expect(menu.className).not.toContain("available-height");
  });
});
