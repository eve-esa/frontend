// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/chat/ToolkitsBrowser", () => ({
  ToolkitsBrowser: () => <div data-testid="toolkits-browser" />,
}));
vi.mock("@/components/profile/ProfileRequiredGate", () => ({
  ProfileRequiredGate: () => null,
}));

const { ToolkitsPage } = await import("./ToolkitsPage");

const renderAt = (entries: string[]) =>
  render(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <Routes>
        <Route path="/toolkits" element={<ToolkitsPage />} />
        <Route path="/" element={<p>new chat</p>} />
        <Route path="/chat/:id" element={<p>a conversation</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("ToolkitsPage", () => {
  it("fills the window with the browser, outside the chat layout", () => {
    renderAt(["/toolkits"]);
    expect(screen.getByTestId("toolkits-browser")).toBeTruthy();
  });

  it("goes back to the page the user came from", () => {
    renderAt(["/chat/abc", "/toolkits"]);
    fireEvent.click(screen.getByTestId("toolkits-back"));
    expect(screen.getByText("a conversation")).toBeTruthy();
  });

  it("goes to a new chat when /toolkits was opened directly", () => {
    renderAt(["/toolkits"]);
    fireEvent.click(screen.getByTestId("toolkits-back"));
    expect(screen.getByText("new chat")).toBeTruthy();
  });
});
