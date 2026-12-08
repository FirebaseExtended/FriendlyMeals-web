import {
  DEFAULT_RECIPES_LIMIT,
  MAX_RECIPES_LIMIT,
  type RecipeFilters,
  type RecipeSort,
} from "@/firebase/data";

export function parseSortParam(raw: string | null): RecipeSort | undefined {
  return raw === "newest" ||
    raw === "title" ||
    raw === "rating" ||
    raw === "likes"
    ? raw
    : undefined;
}

export function parseLimitParam(raw: string | null): number {
  if (!raw) {
    return DEFAULT_RECIPES_LIMIT;
  }
  const parsed = Number(raw);
  if (Number.isNaN(parsed) || parsed < 1) {
    return DEFAULT_RECIPES_LIMIT;
  }
  return Math.min(MAX_RECIPES_LIMIT, Math.floor(parsed));
}

function isBooleanFilterEnabled(raw: string | null): boolean {
  return raw === "1" || raw === "true";
}

export function isLikedFilterEnabled(raw: string | null): boolean {
  return isBooleanFilterEnabled(raw);
}

export function isMineFilterEnabled(raw: string | null): boolean {
  return isBooleanFilterEnabled(raw);
}

export function parseTagsParam(params: URLSearchParams | FormData): string[] {
  return params
    .getAll("tags")
    .flatMap((entry) => (typeof entry === "string" ? entry.split(",") : []))
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export interface CatalogUserFilters {
  likedByUserId?: string;
  authorId?: string;
}

export function parseFiltersFromUrl(
  requestUrl: string,
  userFilters?: CatalogUserFilters
): RecipeFilters {
  const url = new URL(requestUrl);
  const rawMinRating = Number(url.searchParams.get("minRating"));
  const tags = parseTagsParam(url.searchParams);

  return {
    searchTerm: url.searchParams.get("q")?.trim() || undefined,
    minRating:
      !Number.isNaN(rawMinRating) && rawMinRating > 0
        ? rawMinRating
        : undefined,
    tags: tags.length > 0 ? tags : undefined,
    authorId: userFilters?.authorId,
    likedByUserId: userFilters?.likedByUserId,
    sort: parseSortParam(url.searchParams.get("sort")),
    limit: parseLimitParam(url.searchParams.get("limit")),
  };
}

export function getCatalogFormData(form: HTMLFormElement): FormData {
  const raw = new FormData(form);
  const cleaned = new FormData();

  const q = raw.get("q");
  const trimmedQ = typeof q === "string" ? q.trim() : "";
  const hasQuery = Boolean(trimmedQ);
  if (hasQuery) {
    cleaned.set("q", trimmedQ);
  }

  const rawLiked = raw.get("liked");
  if (typeof rawLiked === "string" && isLikedFilterEnabled(rawLiked)) {
    cleaned.set("liked", "1");
  }

  const rawMine = raw.get("mine");
  if (typeof rawMine === "string" && isMineFilterEnabled(rawMine)) {
    cleaned.set("mine", "1");
  }

  const minRating = Number(raw.get("minRating"));
  if (!Number.isNaN(minRating) && minRating > 0) {
    cleaned.set("minRating", String(minRating));
  }

  for (const tag of parseTagsParam(raw)) {
    cleaned.append("tags", tag);
  }

  const rawSort = raw.get("sort");
  const sort = parseSortParam(typeof rawSort === "string" ? rawSort : null);
  if (sort && (hasQuery || sort !== "newest")) {
    cleaned.set("sort", sort);
  }

  return cleaned;
}
