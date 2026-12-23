import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CitationSource } from "@/utilities/citations";

const get = vi.fn();
vi.mock("./axios", () => ({ default: { get: (...args: unknown[]) => get(...args) } }));

const { bibtexForSource, fetchDoiRecord } = await import("./citationMetadata");

const source: CitationSource = {
  id: "s",
  kind: "document",
  title: "Four‐Year Assessment of Methane Point Source Emissions",
  locator: { doi: "https://doi.org/10.1029/2025JD044051" },
  // As the backend now stores it: the year read from Wiley's "08 May 2026".
  meta: { published: "08 May 2026", year: 2026, venue: "Journal of Geophysical Research: Atmospheres" },
};

const record = {
  doi: "10.1029/2025JD044051",
  kind: "article",
  title: "Four‐Year Assessment of Methane Point Source Emissions",
  authors: [{ family: "Huang", given: "Qidan", literal: null }],
  year: 2026,
  month: 5,
  container: "Journal of Geophysical Research: Atmospheres",
  volume: "131",
  issue: "9",
  pages: null,
  publisher: null,
  url: "https://doi.org/10.1029/2025jd044051",
};

beforeEach(() => get.mockReset());

describe("fetchDoiRecord", () => {
  it("asks the backend for the bare DOI", async () => {
    get.mockResolvedValue({ data: record });
    expect(await fetchDoiRecord("10.1029/2025JD044051")).toEqual(record);
    expect(get).toHaveBeenCalledWith("/citations/metadata", { params: { doi: "10.1029/2025JD044051" } });
  });

  it("answers null on 404, 502 or a body that is not a record", async () => {
    get.mockRejectedValueOnce({ response: { status: 404 } });
    expect(await fetchDoiRecord("10.9999/x")).toBeNull();
    get.mockRejectedValueOnce({ response: { status: 502 } });
    expect(await fetchDoiRecord("10.9999/x")).toBeNull();
    get.mockResolvedValueOnce({ data: "<html>" });
    expect(await fetchDoiRecord("10.9999/x")).toBeNull();
  });
});

describe("bibtexForSource", () => {
  it("builds the entry from the DOI record when it answers", async () => {
    get.mockResolvedValue({ data: record });
    const entry = await bibtexForSource(source);
    expect(entry).toMatch(/^@article\{Huang2026,\n {2}author {2}= \{Huang, Qidan\},/);
    expect(entry).toContain("volume  = {131}");
    expect(entry).toContain("month   = may");
  });

  it("builds today's entry from the source when the lookup fails", async () => {
    get.mockRejectedValueOnce({ response: { status: 502 } });
    const entry = await bibtexForSource(source);
    expect(entry).toMatch(/^@article\{FourYear2026,/);
    expect(entry).not.toContain("author");
    expect(entry).toContain("year    = {2026}");
  });

  it("never asks the backend for a source without a DOI", async () => {
    const entry = await bibtexForSource({ id: "w", kind: "web_page", title: "Methane", locator: { url: "https://en.wikipedia.org/wiki/Methane" } });
    expect(get).not.toHaveBeenCalled();
    expect(entry).toContain("howpublished = {Wikipedia}");
  });
});
