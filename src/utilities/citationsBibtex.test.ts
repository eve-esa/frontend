import { describe, expect, it } from "vitest";
import { bibtexKey, citationBibtex, type CitationSource } from "./citations";

const paper: CitationSource = {
  id: "src_1",
  kind: "document",
  provider: "wiley",
  provider_label: "Wiley",
  slug: "wiley",
  title: "Synthesis of Methane Observations Across Scales: Strategies for Deploying a Multitiered Observing Network",
  meta: {
    authors: ["Daniel H. Cusworth", "Riley M. Duren", "Vineet Yadav"],
    year: 2020,
    published: "2020-03-18",
    venue: "Geophysical Research Letters",
  },
  locator: { doi: "https://doi.org/10.1029/2020GL087869", section: "Introduction" },
  open: { type: "url", href: "https://doi.org/10.1029/2020GL087869" },
};

describe("citationBibtex", () => {
  it("makes a journal paper an @article with its authors, journal, year, DOI and link", () => {
    expect(citationBibtex(paper)).toBe(
      [
        "@article{Cusworth2020,",
        "  author  = {Daniel H. Cusworth and Riley M. Duren and Vineet Yadav},",
        "  title   = {{Synthesis of Methane Observations Across Scales: Strategies for Deploying a Multitiered Observing Network}},",
        "  journal = {Geophysical Research Letters},",
        "  year    = {2020},",
        "  doi     = {10.1029/2020GL087869},",
        "  url     = {https://doi.org/10.1029/2020GL087869}",
        "}",
      ].join("\n"),
    );
  });

  it("escapes what LaTeX would read as commands, but not in the link", () => {
    const entry = citationBibtex({
      ...paper,
      title: "Fluxes of CO_2 & CH_4: 50% {up} #1",
      meta: { ...paper.meta, venue: "Earth & Space" },
      locator: {},
      open: { type: "url", href: "https://example.org/a_b?x=1%20" },
    });
    expect(entry).toContain("title   = {{Fluxes of CO\\_2 \\& CH\\_4: 50\\% \\{up\\} \\#1}}");
    expect(entry).toContain("journal = {Earth \\& Space}");
    expect(entry).toContain("url     = {https://example.org/a_b?x=1%20}");
  });

  it("makes a web page without a journal a @misc", () => {
    const entry = citationBibtex({
      id: "w",
      kind: "web_page",
      title: "Sentinel-2 mission",
      locator: { url: "https://sentinels.copernicus.eu/s2" },
    });
    expect(entry).toBe(
      [
        "@misc{Sentinel2,",
        "  title = {{Sentinel-2 mission}},",
        "  url   = {https://sentinels.copernicus.eu/s2}",
        "}",
      ].join("\n"),
    );
  });

  it("names a STAC item by its collection and item, with the year it was taken", () => {
    const entry = citationBibtex({
      id: "s",
      kind: "stac_item",
      title: "S2B_MSIL2A_20240101",
      locator: { stac_collection: "sentinel-2-l2a", stac_item_id: "S2B_1", datetime: "2024-01-01T10:00:00Z" },
      open: { type: "stac", href: "https://stac.example/items/S2B_1" },
    });
    expect(entry).toContain("@misc{S2BMSIL2A202401012024,");
    expect(entry).toContain("howpublished = {STAC collection sentinel-2-l2a, item S2B\\_1}");
    expect(entry).toContain("year         = {2024}");
    expect(entry).toContain("url          = {https://stac.example/items/S2B_1}");
  });

  it("cites the user's own file by its name and where it is, never a link", () => {
    const entry = citationBibtex({
      id: "f",
      kind: "user_file",
      provider: "my_collections",
      provider_label: "My collections",
      title: "report.pdf",
      file: { name: "report final.pdf", document_id: "d1" },
      locator: { page: 4 },
      meta: { authors: ["Somebody Else"] },
    });
    expect(entry).toBe(
      [
        "@misc{Report,",
        "  title = {{report final.pdf}},",
        "  note  = {My collections, Page 4}",
        "}",
      ].join("\n"),
    );
  });
});

describe("bibtexKey", () => {
  it("takes the surname whatever the order of the name, without accents", () => {
    expect(bibtexKey({ ...paper, meta: { authors: ["Müller, Anna"], year: 2019 } })).toBe("Muller2019");
    expect(bibtexKey({ ...paper, meta: { authors: ["José Núñez"], year: 2021 } })).toBe("Nunez2021");
  });

  it("falls back to the title's first word, then to source", () => {
    expect(bibtexKey({ id: "x", title: "The ocean colour index", meta: { year: 2018 } })).toBe(
      "Ocean2018",
    );
    expect(bibtexKey({ id: "x", title: "—" })).toBe("source");
  });
});
