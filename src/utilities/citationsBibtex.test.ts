import { describe, expect, it } from "vitest";
import { bibtexKey, citationBibtex, type DoiRecord, type CitationSource } from "./citations";

/** The day the user read the page: fixed, so the access note is stable. */
const READ = new Date(2026, 11, 23);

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

  it("makes a web page a @misc that names its site and the day it was read", () => {
    const entry = citationBibtex(
      {
        id: "w",
        kind: "web_page",
        title: "Sentinel-2 mission",
        locator: { url: "https://sentinels.copernicus.eu/s2" },
      },
      null,
      READ,
    );
    expect(entry).toBe(
      [
        "@misc{Sentinel2,",
        "  title        = {{Sentinel-2 mission}},",
        "  howpublished = {sentinels.copernicus.eu},",
        "  note         = {Accessed 2026-12-23},",
        "  url          = {https://sentinels.copernicus.eu/s2}",
        "}",
      ].join("\n"),
    );
  });

  it("credits Wikipedia's contributors and names the ESA and eoPortal sites", () => {
    const page = (href: string, title: string): CitationSource => ({
      id: "w",
      kind: "web_page",
      title,
      locator: { url: href },
      open: { type: "url", href },
    });
    const wiki = citationBibtex(page("https://en.wikipedia.org/wiki/Vegetation_index", "Vegetation index"), null, READ);
    expect(wiki).toContain("author       = {{Wikipedia contributors}}");
    expect(wiki).toContain("howpublished = {Wikipedia}");
    expect(wiki).toContain("note         = {Accessed 2026-12-23}");
    expect(citationBibtex(page("https://earth.esa.int/eogateway/faq/x", "FAQ"), null, READ)).toContain(
      "howpublished = {European Space Agency}",
    );
    expect(citationBibtex(page("https://www.eoportal.org/satellite-missions/s6", "Sentinel-6"), null, READ)).toContain(
      "howpublished = {eoPortal}",
    );
  });

  it("names a STAC item by its catalogue, collection and item, with the year it was taken", () => {
    const entry = citationBibtex(
      {
        id: "s",
        kind: "stac_item",
        title: "S2B_MSIL2A_20240101",
        locator: { stac_collection: "sentinel-2-l2a", stac_item_id: "S2B_1", datetime: "2024-01-01T10:00:00Z" },
        open: { type: "stac", href: "https://stac.dataspace.copernicus.eu/v1/items/S2B_1" },
      },
      null,
      READ,
    );
    expect(entry).toContain("@misc{S2B2024,");
    expect(entry).toContain(
      "howpublished = {Copernicus Data Space Ecosystem, STAC collection sentinel-2-l2a, item S2B\\_1}",
    );
    expect(entry).toContain("year         = {2024}");
    expect(entry).toContain("note         = {Accessed 2026-12-23}");
    expect(entry).toContain("url          = {https://stac.dataspace.copernicus.eu/v1/items/S2B_1}");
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

  it("keys a file by the first part of its name, a title by its first word", () => {
    expect(bibtexKey({ id: "f", kind: "user_file", title: "huang_2026_methane_MENA.pdf" })).toBe("Huang");
    expect(bibtexKey({ id: "x", title: "Four‐Year Assessment of Methane", meta: {} })).toBe("FourYear");
  });

  it("falls back to the title's first word, then to source", () => {
    expect(bibtexKey({ id: "x", title: "The ocean colour index", meta: { year: 2018 } })).toBe(
      "Ocean2018",
    );
    expect(bibtexKey({ id: "x", title: "—" })).toBe("source");
  });
});

describe("citationBibtex with the DOI record", () => {
  // What GET /citations/metadata answered for this DOI on the local stack (authors abridged).
  const record: DoiRecord = {
    doi: "10.1029/2025JD044051",
    kind: "article",
    title: "Four‐Year Assessment of Methane Point Source Emissions in the Middle East and North Africa",
    authors: [
      { family: "Huang", given: "Qidan" },
      { family: "Li", given: "Fei" },
    ],
    year: 2026,
    month: 5,
    container: "Journal of Geophysical Research: Atmospheres",
    volume: "131",
    issue: "9",
    pages: "e2025JD044051",
    publisher: "American Geophysical Union (AGU)",
    // Crossref's own form; the entry writes https://doi.org/ instead.
    url: "http://dx.doi.org/10.1029/2025jd044051",
  };
  // The Wiley source as dev stored it: no authors, a date Wiley writes as "08 May 2026".
  const wiley: CitationSource = {
    id: "src_287ef0848153efe9",
    kind: "document",
    provider: "wiley",
    title: "Four‐Year Assessment of Methane Point Source Emissions in the Middle East and North Africa",
    locator: { url: "https://onlinelibrary.wiley.com/ai/10.1029/2025JD044051", doi: "10.1029/2025JD044051" },
    open: { type: "url", href: "https://onlinelibrary.wiley.com/ai/10.1029/2025JD044051" },
    meta: { published: "08 May 2026", venue: "Journal of Geophysical Research: Atmospheres" },
  };

  it("writes the full @article: authors, year, month, journal, volume, number, pages, publisher", () => {
    expect(citationBibtex(wiley, record)).toBe(
      [
        "@article{Huang2026,",
        "  author    = {Huang, Qidan and Li, Fei},",
        "  title     = {{Four‐Year Assessment of Methane Point Source Emissions in the Middle East and North Africa}},",
        "  journal   = {Journal of Geophysical Research: Atmospheres},",
        "  publisher = {American Geophysical Union (AGU)},",
        "  year      = {2026},",
        "  month     = may,",
        "  volume    = {131},",
        "  number    = {9},",
        "  pages     = {e2025JD044051},",
        "  doi       = {10.1029/2025JD044051},",
        "  url       = {https://doi.org/10.1029/2025JD044051}",
        "}",
      ].join("\n"),
    );
  });

  it("puts proceedings and chapters in booktitle, a page range with the BibTeX dash", () => {
    const paper = citationBibtex(wiley, { ...record, kind: "inproceedings", container: "IGARSS 2019", pages: "123-126" });
    expect(paper).toMatch(/^@inproceedings\{Huang2026,/);
    expect(paper).toContain("booktitle = {IGARSS 2019}");
    expect(paper).toContain("pages     = {123--126}");
    expect(citationBibtex(wiley, { ...record, kind: "incollection" })).toMatch(/^@incollection\{/);
  });

  it("braces an organisation so BibTeX keeps it one name, and cites a dataset as @misc", () => {
    const entry = citationBibtex(wiley, {
      doi: "10.5067/MODIS/MOD11A1.061",
      kind: "dataset",
      title: "MODIS/Terra Land Surface Temperature Daily L3 Global 1km",
      authors: [{ literal: "NASA LP DAAC" }],
      year: 2021,
      publisher: "NASA EOSDIS Land Processes DAAC",
    });
    expect(entry).toMatch(/^@misc\{NASALPDAAC2021,/);
    expect(entry).toContain("author       = {{NASA LP DAAC}}");
    expect(entry).toContain("publisher    = {NASA EOSDIS Land Processes DAAC}");
    expect(entry).not.toContain("month");
  });

  it("a report names its institution, a thesis its school", () => {
    expect(citationBibtex(wiley, { ...record, kind: "report", container: null })).toMatch(
      /^@techreport\{[\s\S]*institution +=\s\{American Geophysical Union \(AGU\)\}/,
    );
    expect(citationBibtex(wiley, { ...record, kind: "thesis", container: null })).toMatch(
      /^@phdthesis\{[\s\S]*school +=\s\{American Geophysical Union \(AGU\)\}/,
    );
  });

  it("keeps what the source has when the record lacks it", () => {
    const entry = citationBibtex(
      { ...wiley, meta: { ...wiley.meta, authors: ["Qidan Huang"], year: 2026 } },
      { doi: record.doi, kind: "article", authors: [] },
    );
    expect(entry).toContain("author  = {Qidan Huang}");
    expect(entry).toContain("title   = {{Four‐Year Assessment");
    expect(entry).toContain("journal = {Journal of Geophysical Research: Atmospheres}");
    expect(entry).toContain("year    = {2026}");
    // The DOI link, never Wiley's AI-gateway page.
    expect(entry).toContain("url     = {https://doi.org/10.1029/2025JD044051}");
  });

  it("escapes the record's text, and every entry's braces balance", () => {
    const entry = citationBibtex(wiley, { ...record, title: "CO_2 & CH_4 {fluxes}", authors: [{ family: "O'Neil & Co" }] });
    expect(entry).toContain("title     = {{CO\\_2 \\& CH\\_4 \\{fluxes\\}}}");
    expect(entry).toContain("author    = {O'Neil \\& Co}");
    const depth = [...entry].reduce((d, ch, i) => (entry[i - 1] === "\\" ? d : ch === "{" ? d + 1 : ch === "}" ? d - 1 : d), 0);
    expect(depth).toBe(0);
  });
});
