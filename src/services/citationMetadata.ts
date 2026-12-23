import api from "./axios";
import { citationBibtex, doiOf, type DoiRecord, type CitationSource } from "@/utilities/citations";

/**
 * The DOI record of one work, from `GET /citations/metadata` (backend asks doi.org on every
 * call; the browser never does, so Crossref sees neither the user's address nor their papers).
 * Null when the backend cannot tell: unknown DOI (404), doi.org failed (502), or any error.
 */
export const fetchDoiRecord = async (doi: string): Promise<DoiRecord | null> => {
  try {
    const { data } = await api.get<DoiRecord>("/citations/metadata", { params: { doi } });
    return data && typeof data.doi === "string" ? data : null;
  } catch {
    return null;
  }
};

/**
 * The BibTeX entry "Copy BibTeX" copies: from the DOI record when the source has a DOI and the
 * record answers, else from the source alone. Never rejects.
 */
export const bibtexForSource = async (source: CitationSource): Promise<string> => {
  const doi = doiOf(source);
  const metadata = doi ? await fetchDoiRecord(doi) : null;
  return citationBibtex(source, metadata);
};
