/**
 * @vitest-environment jsdom
 */
import { createContext, useContext, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CustomModel, ProviderCatalog } from "@/types";
import { CustomModelFields } from "./CustomModelFields";
import { useCustomModelForm } from "./useCustomModelForm";

const post = vi.fn();
const patch = vi.fn();
const toastError = vi.fn();

vi.mock("@/services/axios", () => ({
  default: {
    post: (...args: unknown[]) => post(...args),
    patch: (...args: unknown[]) => patch(...args),
    delete: vi.fn(),
    get: vi.fn(),
  },
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: (...args: unknown[]) => toastError(...args) },
}));

// Radix's Select needs pointer APIs jsdom lacks: a plain listbox with the same props stands in.
vi.mock("@/components/ui/Select", () => {
  type Ctx = {
    value?: string;
    disabled?: boolean;
    onValueChange?: (value: string) => void;
  };
  const SelectContext = createContext<Ctx>({});
  return {
    Select: ({ children, ...ctx }: Ctx & { children?: ReactNode }) => (
      <SelectContext.Provider value={ctx}>{children}</SelectContext.Provider>
    ),
    SelectTrigger: ({ children, id, "data-testid": testId }: Record<string, unknown>) => {
      const { disabled } = useContext(SelectContext);
      return (
        <button type="button" id={id as string} data-testid={testId as string} disabled={disabled}>
          {children as ReactNode}
        </button>
      );
    },
    SelectValue: ({ placeholder, children }: { placeholder?: string; children?: ReactNode }) => {
      const { value } = useContext(SelectContext);
      return <span>{value ? (children ?? value) : placeholder}</span>;
    },
    SelectContent: ({ children }: { children?: ReactNode }) => (
      <div role="listbox">{children}</div>
    ),
    SelectItem: ({ value, children }: { value: string; children?: ReactNode }) => {
      const { onValueChange } = useContext(SelectContext);
      return (
        <div role="option" data-value={value} onClick={() => onValueChange?.(value)}>
          {children}
        </div>
      );
    },
  };
});
const providers: ProviderCatalog[] = [
  {
    id: "claude",
    display_name: "Anthropic",
    models: [
      {
        id: "c1",
        display_name: "Catalog Sonnet",
        model_name: "claude-sonnet-4",
        context_window: 200000,
      },
    ],
  },
  {
    id: "openai",
    display_name: "OpenAI",
    models: [{ id: "o1", display_name: "Catalog GPT", model_name: "gpt-5" }],
  },
];

const live = {
  models: [
    {
      model_name: "claude-opus-4-8",
      display_name: "Claude Opus 4.8",
      context_window: 200000,
      max_output_tokens: 64000,
      input_cost_per_mtok: 5,
      output_cost_per_mtok: 25,
      reasoning: true,
      tool_call: true,
      vision: true,
    },
    {
      model_name: "claude-bare",
      display_name: "Claude Bare",
      context_window: null,
    },
  ],
};

const Harness = ({ initialEditing = null }: { initialEditing?: CustomModel | null }) => {
  const model = useCustomModelForm({ providers, initialEditing });
  return (
    <form onSubmit={model.submit}>
      <CustomModelFields model={model} idPrefix="settings-models" />
      <button
        type="submit"
        data-testid="settings-models-save"
        disabled={model.isPending || !model.canSubmit}
      />
    </form>
  );
};

let client: QueryClient;

const renderForm = (initialEditing: CustomModel | null = null) => {
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Harness initialEditing={initialEditing} />
    </QueryClientProvider>,
  );
};

const typeKey = (value: string) => {
  const input = screen.getByTestId("settings-models-api-key");
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

const apiError = (status: number, detail: unknown) =>
  Object.assign(new Error("request failed"), {
    response: { status, data: { detail } },
  });

const availableCalls = () =>
  post.mock.calls.filter(([url]) => url === "/users/custom-models/available");

const optionNames = () =>
  screen
    .getAllByRole("option")
    .map((el) => el.getAttribute("data-value"))
    .filter((value) => value !== "claude" && value !== "openai");

beforeEach(() => {
  post.mockReset();
  patch.mockReset();
  toastError.mockReset();
});
afterEach(cleanup);

describe("custom model form", () => {
  it("has no display name field and lists Provider, API key, Model in that order", () => {
    renderForm();
    expect(screen.queryByTestId("settings-models-name")).toBeNull();
    const provider = screen.getByTestId("settings-models-provider");
    const key = screen.getByTestId("settings-models-api-key");
    const catalog = screen.getByTestId("settings-models-catalog");
    expect(provider.compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(key.compareDocumentPosition(catalog) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the model select disabled until a key has listed models", () => {
    renderForm();
    expect((screen.getByTestId("settings-models-catalog") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("settings-models-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("lists the provider's models when the key loses focus, and only once per key", async () => {
    post.mockResolvedValue({ data: live });
    renderForm();
    typeKey("sk-live");
    await waitFor(() => expect(optionNames()).toContain("claude-opus-4-8"));
    expect(availableCalls()).toEqual([
      ["/users/custom-models/available", { provider_id: "claude", api_key: "sk-live" }],
    ]);
    expect(screen.getByRole("option", { name: /Claude Opus 4.8/ })).toBeTruthy();
    expect(screen.queryByText("Catalog Sonnet")).toBeNull();

    fireEvent.blur(screen.getByTestId("settings-models-api-key"));
    expect(availableCalls()).toHaveLength(1);
  });

  it("does not call the provider for an empty key", () => {
    renderForm();
    fireEvent.blur(screen.getByTestId("settings-models-api-key"));
    expect(post).not.toHaveBeenCalled();
  });

  it("disables the model select with Loading models while the list loads", async () => {
    let resolve: (value: unknown) => void = vi.fn();
    post.mockReturnValue(new Promise((r) => (resolve = r)));
    renderForm();
    typeKey("sk-live");
    await waitFor(() =>
      expect((screen.getByTestId("settings-models-catalog") as HTMLButtonElement).disabled).toBe(true),
    );
    expect(screen.getByTestId("settings-models-catalog").textContent).toContain("Loading models");
    // Save stays clickable while the list loads: the click waits for the answer.
    expect((screen.getByTestId("settings-models-save") as HTMLButtonElement).disabled).toBe(false);

    resolve({ data: live });
    await waitFor(() =>
      expect((screen.getByTestId("settings-models-catalog") as HTMLButtonElement).disabled).toBe(false),
    );
    expect(screen.getByTestId("settings-models-catalog").textContent).toContain("Claude Opus 4.8");
  });

  it("asks again when the provider changes with a key present", async () => {
    post.mockResolvedValue({ data: live });
    renderForm();
    typeKey("sk-live");
    await waitFor(() => expect(availableCalls()).toHaveLength(1));
    fireEvent.click(screen.getByRole("option", { name: "OpenAI" }));
    await waitFor(() => expect(availableCalls()).toHaveLength(2));
    expect(availableCalls()[1][1]).toEqual({ provider_id: "openai", api_key: "sk-live" });
  });

  it("shows the details of the chosen model as text under the select, and nothing for a bare one", async () => {
    post.mockResolvedValue({ data: live });
    renderForm();
    typeKey("sk-live");
    const info = await screen.findByTestId("settings-models-info-claude-opus-4-8");
    expect(info.tagName).toBe("P");
    expect(info.textContent).toContain("200k context");
    expect(info.textContent).toContain("64k max output");
    expect(info.textContent).toContain("$5 / $25 per 1M tokens in/out");
    expect(info.textContent).toContain("Reasoning, tools, vision");
    // The details are not inside an option and are reachable from the select.
    expect(info.closest("[role=option]")).toBeNull();
    expect(info.parentElement?.getAttribute("aria-live")).toBe("polite");
    // A model with no metadata has no details line.
    fireEvent.click(screen.getByRole("option", { name: /Claude Bare/ }));
    expect(screen.queryByTestId("settings-models-info-claude-bare")).toBeNull();
    expect(screen.queryByTestId("settings-models-info-claude-opus-4-8")).toBeNull();
  });

  it("shows the model_name on a second line of every option", async () => {
    post.mockResolvedValue({ data: live });
    renderForm();
    typeKey("sk-live");
    const option = await screen.findByRole("option", { name: /Claude Opus 4.8/ });
    expect(option.textContent).toContain("Claude Opus 4.8");
    expect(option.textContent).toContain("claude-opus-4-8");
  });

  it("on 502 shows the backend message under the key and falls back to the catalogue", async () => {
    post.mockRejectedValue(
      apiError(502, { code: "provider_rejected_key", message: "The provider refused this key." }),
    );
    renderForm();
    typeKey("sk-bad");
    const error = await screen.findByTestId("settings-models-key-error");
    expect(error.textContent).toBe("The provider refused this key.");
    expect(optionNames()).toEqual(["claude-sonnet-4"]);
    expect(screen.getByTestId("settings-models-info-claude-sonnet-4").textContent).toContain(
      "200k context",
    );
    await waitFor(() =>
      expect((screen.getByTestId("settings-models-save") as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it("clears the key error when a new key is tried", async () => {
    post.mockRejectedValueOnce(apiError(502, { code: "provider_unavailable", message: "Down." }));
    post.mockResolvedValueOnce({ data: live });
    renderForm();
    typeKey("sk-one");
    await screen.findByTestId("settings-models-key-error");
    typeKey("sk-two");
    await waitFor(() => expect(screen.queryByTestId("settings-models-key-error")).toBeNull());
  });

  it("submits provider_id, api_key and model_name, nothing else", async () => {
    post.mockResolvedValueOnce({ data: live });
    post.mockResolvedValueOnce({ data: {} });
    renderForm();
    typeKey("sk-live");
    await screen.findByTestId("settings-models-info-claude-opus-4-8");
    fireEvent.click(screen.getByRole("option", { name: /Claude Bare/ }));
    fireEvent.click(screen.getByTestId("settings-models-save"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post.mock.calls[1]).toEqual([
      "/users/custom-models",
      { provider_id: "claude", api_key: "sk-live", model_name: "claude-bare" },
    ]);
  });

  it("shows the duplicate copy on 409 custom_model_exists", async () => {
    post.mockResolvedValueOnce({ data: live });
    post.mockRejectedValueOnce(
      apiError(409, { code: "custom_model_exists", message: "Custom model already exists." }),
    );
    renderForm();
    typeKey("sk-live");
    await screen.findByTestId("settings-models-info-claude-opus-4-8");
    fireEvent.click(screen.getByTestId("settings-models-save"));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("You already added this model"));
  });

  it("shows No models for this key and falls back to the catalogue on an empty list", async () => {
    post.mockResolvedValue({ data: { models: [] } });
    renderForm();
    typeKey("sk-empty");
    const error = await screen.findByTestId("settings-models-key-error");
    expect(error.textContent).toBe("No models for this key");
    expect(optionNames()).toEqual(["claude-sonnet-4"]);
  });

  it("trims the key before it is sent", async () => {
    post.mockResolvedValue({ data: live });
    renderForm();
    typeKey("  sk-live \n");
    await waitFor(() => expect(availableCalls()).toHaveLength(1));
    expect(availableCalls()[0][1]).toEqual({ provider_id: "claude", api_key: "sk-live" });
  });

  it("does not keep the key in the mutation cache after the list answers", async () => {
    post.mockResolvedValue({ data: live });
    renderForm();
    typeKey("sk-live");
    await screen.findByTestId("settings-models-info-claude-opus-4-8");
    fireEvent.change(screen.getByTestId("settings-models-api-key"), { target: { value: "x" } });
    await waitFor(() => expect(client.getMutationCache().getAll()).toHaveLength(0));
  });

  it("marks the key field private for session replay", () => {
    renderForm();
    expect(screen.getByTestId("settings-models-api-key").hasAttribute("data-private")).toBe(true);
  });

  it("lists again with the same key after a provider_unavailable answer", async () => {
    post.mockRejectedValueOnce(apiError(502, { code: "provider_unavailable", message: "Down." }));
    post.mockResolvedValueOnce({ data: live });
    renderForm();
    typeKey("sk-live");
    await screen.findByTestId("settings-models-key-error");
    fireEvent.blur(screen.getByTestId("settings-models-api-key"));
    await waitFor(() => expect(optionNames()).toContain("claude-opus-4-8"));
    expect(availableCalls()).toHaveLength(2);
  });

  it("ignores a list that answers after the key changed, whatever the order", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    post.mockImplementation(
      () => new Promise((resolve) => resolvers.push(resolve)),
    );
    renderForm();
    typeKey("sk-a");
    await waitFor(() => expect(availableCalls()).toHaveLength(1));
    typeKey("sk-b");
    await waitFor(() => expect(availableCalls()).toHaveLength(2));
    // B answers first, then the late answer for A.
    resolvers[1]({
      data: { models: [{ model_name: "model-b", display_name: "Model B" }] },
    });
    await waitFor(() => expect(optionNames()).toEqual(["model-b"]));
    resolvers[0]({
      data: { models: [{ model_name: "model-a", display_name: "Model A" }] },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(optionNames()).toEqual(["model-b"]);
  });

  it("drops the list of a key that was edited and does not save with the old list", async () => {
    post.mockResolvedValueOnce({ data: live });
    renderForm();
    typeKey("sk-live");
    await screen.findByTestId("settings-models-info-claude-opus-4-8");
    fireEvent.change(screen.getByTestId("settings-models-api-key"), {
      target: { value: "sk-other" },
    });
    await waitFor(() => expect(screen.queryAllByRole("option").length).toBe(2));
    expect(optionNames()).toEqual([]);
    expect((screen.getByTestId("settings-models-catalog") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Enter in the key field only lists the models, it never saves", async () => {
    post.mockResolvedValueOnce({ data: live });
    renderForm();
    const input = screen.getByTestId("settings-models-api-key");
    fireEvent.change(input, { target: { value: "sk-live" } });
    // fireEvent returns false when the default action (form submission) was prevented.
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
    await waitFor(() => expect(optionNames()).toContain("claude-opus-4-8"));
    await new Promise((r) => setTimeout(r, 20));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe("/users/custom-models/available");
  });

  it("a click on Save with no model picked by the user lists the models and does not save", async () => {
    let resolve: (value: unknown) => void = vi.fn();
    post.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderForm();
    typeKey("sk-live");
    await waitFor(() =>
      expect((screen.getByTestId("settings-models-catalog") as HTMLButtonElement).disabled).toBe(true),
    );
    fireEvent.click(screen.getByTestId("settings-models-save"));
    resolve({ data: live });
    await waitFor(() => expect(optionNames()).toContain("claude-opus-4-8"));
    await new Promise((r) => setTimeout(r, 20));
    // The first model is preselected, not picked: nothing was created.
    expect(post).toHaveBeenCalledTimes(1);
  });

  describe("editing", () => {
    const existing: CustomModel = {
      id: "cm-1",
      display_name: "Claude Opus 4.8",
      provider_id: "claude",
      catalog_model_id: "c1",
      provider_display_name: "Anthropic",
      model_display_name: "Claude Sonnet",
      model_name: "claude-sonnet-4",
      has_api_key: true,
      created_at: "2026-11-12T00:00:00Z",
      updated_at: "2026-11-12T00:00:00Z",
    };

    it("has no name field, keeps the model, and saves without a key", async () => {
      patch.mockResolvedValue({ data: existing });
      renderForm(existing);
      expect(screen.queryByTestId("settings-models-name")).toBeNull();
      expect(screen.getByTestId("settings-models-catalog").textContent).toContain("Catalog Sonnet");
      fireEvent.click(screen.getByTestId("settings-models-save"));
      await waitFor(() => expect(patch).toHaveBeenCalled());
      expect(patch.mock.calls[0]).toEqual([
        "/users/custom-models/cm-1",
        { model_name: "claude-sonnet-4" },
      ]);
    });

    it("rotating the key lists live models and sends the new key with the model the user picks", async () => {
      post.mockResolvedValueOnce({ data: live });
      patch.mockResolvedValue({ data: existing });
      renderForm(existing);
      typeKey("sk-new");
      await screen.findByRole("option", { name: /Claude Opus 4.8/ });
      fireEvent.click(screen.getByRole("option", { name: /Claude Opus 4.8/ }));
      fireEvent.click(screen.getByTestId("settings-models-save"));
      await waitFor(() => expect(patch).toHaveBeenCalled());
      expect(patch.mock.calls[0]).toEqual([
        "/users/custom-models/cm-1",
        { model_name: "claude-opus-4-8", api_key: "sk-new" },
      ]);
    });

    it("keeps the saved model when the new key's list does not hold it", async () => {
      post.mockResolvedValueOnce({ data: live });
      patch.mockResolvedValue({ data: existing });
      renderForm(existing);
      typeKey("sk-new");
      await screen.findByRole("option", { name: /Claude Opus 4.8/ });
      // The saved model stays in the list and selected.
      expect(optionNames()).toContain("claude-sonnet-4");
      expect(screen.getByTestId("settings-models-catalog").textContent).toContain("Claude Sonnet");
      fireEvent.click(screen.getByTestId("settings-models-save"));
      await waitFor(() => expect(patch).toHaveBeenCalled());
      expect(patch.mock.calls[0]).toEqual([
        "/users/custom-models/cm-1",
        { model_name: "claude-sonnet-4", api_key: "sk-new" },
      ]);
    });

    it("keeps the saved model when the list call fails", async () => {
      post.mockRejectedValueOnce(
        apiError(502, { code: "provider_rejected_key", message: "Refused." }),
      );
      patch.mockResolvedValue({ data: existing });
      renderForm({ ...existing, model_name: "claude-gone", model_display_name: "Gone model" });
      typeKey("sk-new");
      await screen.findByTestId("settings-models-key-error");
      expect(screen.getByTestId("settings-models-catalog").textContent).toContain("Gone model");
    });

    it("a click on Save while the new key's list loads saves once it arrives", async () => {
      let resolve: (value: unknown) => void = vi.fn();
      post.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      patch.mockResolvedValue({ data: existing });
      renderForm(existing);
      typeKey("sk-new");
      await waitFor(() =>
        expect((screen.getByTestId("settings-models-catalog") as HTMLButtonElement).disabled).toBe(true),
      );
      fireEvent.click(screen.getByTestId("settings-models-save"));
      expect(patch).not.toHaveBeenCalled();
      resolve({ data: live });
      await waitFor(() => expect(patch).toHaveBeenCalled());
      expect(patch.mock.calls[0]).toEqual([
        "/users/custom-models/cm-1",
        { model_name: "claude-sonnet-4", api_key: "sk-new" },
      ]);
    });

    it("a queued save does not run when the list fails", async () => {
      let reject: (reason: unknown) => void = vi.fn();
      post.mockReturnValueOnce(new Promise((_, r) => (reject = r)));
      renderForm(existing);
      typeKey("sk-bad");
      await waitFor(() =>
        expect((screen.getByTestId("settings-models-catalog") as HTMLButtonElement).disabled).toBe(true),
      );
      fireEvent.click(screen.getByTestId("settings-models-save"));
      reject(apiError(502, { code: "provider_rejected_key", message: "Refused." }));
      await screen.findByTestId("settings-models-key-error");
      await new Promise((r) => setTimeout(r, 20));
      expect(patch).not.toHaveBeenCalled();
    });
  });
});
