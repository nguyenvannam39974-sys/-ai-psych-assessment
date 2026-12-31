/** Visual availability is independent of how many rows an endpoint returned. */
export type EntryLoadState = "loading" | "refreshing" | "unavailable" | "stale" | "fresh";

export function entryLoadState(input: { loading: boolean; failed: boolean; hasSnapshot: boolean }): EntryLoadState {
  if (input.failed) return input.hasSnapshot ? "stale" : "unavailable";
  if (input.loading) return input.hasSnapshot ? "refreshing" : "loading";
  return input.hasSnapshot ? "fresh" : "loading";
}

export type EntryListState = "loading" | "unavailable" | "stale" | "stale-other-filter" | "empty" | "ready";

export function entryListState(state: EntryLoadState, count: number, matchesFilter = true): EntryListState {
  if (state === "loading" || state === "refreshing") return "loading";
  if (state === "unavailable") return "unavailable";
  if (state === "stale") return matchesFilter ? "stale" : "stale-other-filter";
  if (!matchesFilter) return "loading";
  return count === 0 ? "empty" : "ready";
}

export function entrySnapshotTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date);
}

export function normaliseCatalogSearch(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("zh-CN").replace(/[\s‐‑–—-]+/g, "").trim();
}

export function matchesCatalogTerm(terms: readonly string[], query: string) {
  const needle = normaliseCatalogSearch(query);
  return !needle || terms.some((term) => normaliseCatalogSearch(term).includes(needle));
}
