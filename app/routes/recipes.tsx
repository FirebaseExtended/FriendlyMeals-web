import {
  useEffect,
  useRef,
  useState,
  ViewTransition,
  type FC,
  type RefObject,
} from "react";
import {
  data,
  Form,
  href,
  Link,
  NavigationType,
  redirect,
  useFetcher,
  useLocation,
  useNavigation,
  useNavigationType,
  useRevalidator,
  useSearchParams,
  useSubmit,
} from "react-router";
import {
  AlertCircle,
  BookOpen,
  ChefHat,
  Database,
  Heart,
  Search,
  Sparkles,
} from "lucide-react";
import type { Route } from "./+types/recipes";
import { useAuthUser, getUser } from "@/firebase/auth";
import {
  getTop5Tags,
  MAX_RECIPES_LIMIT,
  queryRecipes,
  RECIPES_LIMIT_STEP,
  type Recipe,
} from "@/firebase/data";
import { FilterPanel } from "@/components/FilterPanel";
import { RecipeCard } from "@/components/RecipeCard";
import { SearchBar } from "@/components/SearchBar";
import { SortControl } from "@/components/SortControl";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { consumeInitialHydration } from "@/lib/hydration.client";
import {
  getCatalogFormData,
  isLikedFilterEnabled,
  isMineFilterEnabled,
  parseFiltersFromUrl,
  parseLimitParam,
  parseTagsParam,
  type CatalogUserFilters,
} from "@/lib/recipes-catalog";
import { cn } from "@/lib/utils";

const SEARCH_DEBOUNCE_MS = 300;

interface CatalogQueryError {
  code: "failed-precondition" | "invalid-argument";
  status: 503 | 400;
  message: string;
}

interface CatalogLoaderData {
  recipes: Recipe[];
  hasMore: boolean;
  topTags: string[];
  pendingClientFilter: boolean;
  queryError: CatalogQueryError | null;
}

function clearTimeoutRef(
  timerRef: RefObject<ReturnType<typeof setTimeout> | null>
) {
  if (timerRef.current !== null) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
}

function getQueryError(
  error: unknown,
  hasSearchTerm: boolean
): CatalogQueryError | null {
  if (!hasSearchTerm || !error || typeof error !== "object") {
    return null;
  }
  const code = "code" in error ? error.code : undefined;
  if (
    code === "failed-precondition" ||
    code === "firestore/failed-precondition"
  ) {
    return {
      code: "failed-precondition",
      status: 503,
      message:
        "Your Firestore search index is still building; try again in a minute.",
    };
  }
  if (code === "invalid-argument" || code === "firestore/invalid-argument") {
    return {
      code: "invalid-argument",
      status: 400,
      message: "Invalid search query syntax.",
    };
  }
  return null;
}

export function headers({ loaderHeaders, errorHeaders }: Route.HeadersArgs) {
  if (errorHeaders) {
    return {};
  }
  const cacheControl = loaderHeaders.get("Cache-Control");
  return cacheControl ? { "Cache-Control": cacheControl } : {};
}

export function meta() {
  return [
    { title: "All Recipes - Friendly Meals" },
    { name: "description", content: "Browse community recipes" },
  ];
}

async function loadRecipesCatalog(
  request: Request,
  userFilters?: CatalogUserFilters
): Promise<CatalogLoaderData> {
  const filters = parseFiltersFromUrl(request.url, userFilters);
  const hasSearchTerm = Boolean(filters.searchTerm);
  const [recipesResult, topTagsResult] = await Promise.allSettled([
    queryRecipes(filters),
    getTop5Tags(),
  ]);

  const topTags =
    topTagsResult.status === "fulfilled" ? topTagsResult.value : [];

  if (recipesResult.status === "rejected") {
    const queryError = getQueryError(recipesResult.reason, hasSearchTerm);
    if (queryError) {
      return {
        recipes: [],
        hasMore: false,
        topTags,
        pendingClientFilter: false,
        queryError,
      };
    }
    throw recipesResult.reason;
  }

  return {
    recipes: recipesResult.value.recipes,
    hasMore: recipesResult.value.hasMore,
    topTags,
    pendingClientFilter: false,
    queryError: null,
  };
}

// Initial HTML request renders on Cloud Run so search engines and agents get full HTML
export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const wantsLiked = isLikedFilterEnabled(url.searchParams.get("liked"));
  const wantsMine = isMineFilterEnabled(url.searchParams.get("mine"));

  if (wantsLiked || wantsMine) {
    const topTags = await getTop5Tags().catch(() => []);
    return data<CatalogLoaderData>(
      {
        recipes: [],
        hasMore: false,
        topTags,
        pendingClientFilter: true,
        queryError: null,
      },
      {
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }

  const payload = await loadRecipesCatalog(request);
  if (payload.queryError) {
    return data(payload, {
      status: payload.queryError.status,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return data(payload, {
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
}

// Hydrates `?liked=1` / `?mine=1` from IndexedDB auth and queries Firestore directly on SPA navigations
export async function clientLoader({
  request,
  serverLoader,
}: Route.ClientLoaderArgs) {
  const isInitial = consumeInitialHydration(request.url);
  const url = new URL(request.url);
  const wantsLiked = isLikedFilterEnabled(url.searchParams.get("liked"));
  const wantsMine = isMineFilterEnabled(url.searchParams.get("mine"));

  if (wantsLiked || wantsMine) {
    const user = await getUser();
    if (!user) {
      url.searchParams.delete("liked");
      url.searchParams.delete("mine");
      url.searchParams.delete("limit");
      const fallbackQs = url.searchParams.toString();
      throw redirect(
        fallbackQs ? `${href("/recipes")}?${fallbackQs}` : href("/recipes")
      );
    }
    return loadRecipesCatalog(request, {
      likedByUserId: wantsLiked ? user.uid : undefined,
      authorId: wantsMine ? user.uid : undefined,
    });
  }

  if (isInitial) {
    return serverLoader();
  }
  return loadRecipesCatalog(request);
}
clientLoader.hydrate = true as const;

export async function clientAction({ request }: Route.ClientActionArgs) {
  const user = await getUser();
  if (!user) {
    return redirect(
      `${href("/login")}?redirectTo=${encodeURIComponent(href("/recipes"))}`
    );
  }

  const formData = await request.formData();
  if (formData.get("intent") !== "seed") {
    return data(
      { ok: false as const, error: "Unsupported action." },
      { status: 400 }
    );
  }

  try {
    const { seedSampleRecipes } = await import("@/firebase/seed.client");
    await seedSampleRecipes(user.uid);
    return { ok: true as const };
  } catch (error) {
    console.error("[seedSampleRecipes]", error);
    return data(
      {
        ok: false as const,
        error: "Couldn't seed sample recipes right now. Please try again.",
      },
      { status: 500 }
    );
  }
}

const RecipesListSkeleton: FC = () => (
  <ul
    role="status"
    aria-live="polite"
    aria-label="Loading recipes"
    className="flex flex-col gap-3"
  >
    {[0, 1, 2].map((item) => (
      <li
        key={item}
        className="rounded-md border bg-card px-5 py-3.5 shadow-xs animate-pulse space-y-2.5"
      >
        <div className="h-5 w-1/2 rounded-md bg-muted" />
        <div className="h-3.5 w-1/3 rounded-md bg-muted" />
        <div className="flex gap-1.5 pt-0.5">
          <div className="h-5 w-16 rounded-md bg-muted" />
          <div className="h-5 w-20 rounded-md bg-muted" />
        </div>
      </li>
    ))}
  </ul>
);

const ZeroState: FC = () => {
  const seedFetcher = useFetcher<typeof clientAction>();
  const isSeeding = seedFetcher.state !== "idle";
  const seedError =
    seedFetcher.state === "idle" && seedFetcher.data && !seedFetcher.data.ok
      ? seedFetcher.data.error
      : undefined;

  return (
    <div className="flex h-full flex-1 flex-col gap-4 p-4 md:gap-8 md:p-10">
      <Empty className="border border-dashed bg-card">
        <EmptyMedia variant="icon">
          <BookOpen aria-hidden="true" className="h-6 w-6" />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>No recipes yet</EmptyTitle>
          <EmptyDescription>
            Generate a recipe with Gemini or seed starter recipes to build the
            community cookbook.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button asChild>
              <Link to={href("/generate")} prefetch="intent">
                Generate Recipe
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isSeeding}
              onClick={() => {
                void seedFetcher.submit({ intent: "seed" }, { method: "post" });
              }}
              className={cn(
                "gap-1.5 bg-card",
                isSeeding && "disabled:opacity-100"
              )}
            >
              {isSeeding ? (
                <>
                  <Spinner className="size-4" />
                  <span>Seeding recipes...</span>
                </>
              ) : (
                <>
                  <Database aria-hidden="true" className="size-4" />
                  <span>Seed 20 recipes</span>
                </>
              )}
            </Button>
          </div>
          {seedError && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {seedError}
            </p>
          )}
        </EmptyContent>
      </Empty>
    </div>
  );
};

export default function RecipesPage({ loaderData }: Route.ComponentProps) {
  const { recipes, hasMore, topTags, pendingClientFilter, queryError } =
    loaderData;
  const user = useAuthUser();
  const location = useLocation();
  const navigation = useNavigation();
  const navigationType = useNavigationType();
  const revalidator = useRevalidator();
  const [searchParams] = useSearchParams();
  const submit = useSubmit();
  const [filterOpen, setFilterOpen] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const recipesPath = href("/recipes");

  useEffect(() => () => clearTimeoutRef(searchTimerRef), []);

  // Keep uncontrolled search input synced on Back/Forward navigation or brand link reset
  useEffect(() => {
    const qInput = formRef.current?.elements.namedItem("q");
    if (
      qInput instanceof HTMLInputElement &&
      (navigationType === NavigationType.Pop ||
        document.activeElement !== qInput)
    ) {
      clearTimeoutRef(searchTimerRef);
      qInput.value = new URLSearchParams(location.search).get("q") ?? "";
    }
  }, [location.search, navigationType]);

  const submitCatalogForm = (form: HTMLFormElement, force = false) => {
    const cleanedFormData = getCatalogFormData(form);
    const nextParams = new URLSearchParams();
    for (const [key, value] of cleanedFormData.entries()) {
      if (typeof value === "string") {
        nextParams.append(key, value);
      }
    }

    const targetSearch =
      navigation.state !== "idle" &&
      navigation.location?.pathname === recipesPath
        ? navigation.location.search
        : location.search;
    if (
      !force &&
      nextParams.toString() === new URLSearchParams(targetSearch).toString()
    ) {
      return;
    }

    const prevQuery = searchParams.get("q")?.trim() ?? "";
    const nextQuery = nextParams.get("q") ?? "";
    const isStartingNewSearch = !prevQuery && Boolean(nextQuery);

    void submit(cleanedFormData, {
      method: "get",
      action: recipesPath,
      replace: !isStartingNewSearch,
      preventScrollReset: true,
    });
  };

  const activeQueryText = searchParams.get("q")?.trim() || "";
  const activeLikedOnly = isLikedFilterEnabled(searchParams.get("liked"));
  const activeMineOnly = isMineFilterEnabled(searchParams.get("mine"));
  const activeMinRating = Number(searchParams.get("minRating")) || 0;
  const activeTags = parseTagsParam(searchParams);
  const hasFilters =
    activeLikedOnly ||
    activeMineOnly ||
    Boolean(activeQueryText) ||
    activeMinRating > 0 ||
    activeTags.length > 0;

  if (
    !pendingClientFilter &&
    (!recipes || recipes.length === 0) &&
    !hasFilters &&
    !queryError
  ) {
    return <ZeroState />;
  }

  const currentLimit = parseLimitParam(searchParams.get("limit"));
  const nextLimit = Math.min(
    MAX_RECIPES_LIMIT,
    currentLimit + RECIPES_LIMIT_STEP
  );

  const showMoreParams = new URLSearchParams(searchParams);
  showMoreParams.set("limit", String(nextLimit));
  const showMoreHref = `${recipesPath}?${showMoreParams.toString()}`;

  const isLoadingMore =
    navigation.state !== "idle" &&
    navigation.location?.pathname === recipesPath &&
    parseLimitParam(
      new URLSearchParams(navigation.location.search).get("limit")
    ) > currentLimit;

  const canFilterByUser = Boolean(user);
  const isSignedOut = user === null;
  const countLabel = hasMore ? `${recipes.length}+` : String(recipes.length);
  const isRetrying = revalidator.state === "loading";

  const isEmptyLikedOnly =
    activeLikedOnly &&
    !activeMineOnly &&
    !activeQueryText &&
    activeMinRating === 0 &&
    activeTags.length === 0;

  const isEmptyMineOnly =
    activeMineOnly &&
    !activeLikedOnly &&
    !activeQueryText &&
    activeMinRating === 0 &&
    activeTags.length === 0;

  return (
    <Form
      ref={formRef}
      method="get"
      action={recipesPath}
      replace
      preventScrollReset
      onSubmit={(e) => {
        e.preventDefault();
        clearTimeoutRef(searchTimerRef);
        submitCatalogForm(e.currentTarget, true);
      }}
      onChange={(e) => {
        clearTimeoutRef(searchTimerRef);
        if (e.target instanceof HTMLInputElement && e.target.name === "q") {
          const form = e.currentTarget;
          searchTimerRef.current = setTimeout(() => {
            searchTimerRef.current = null;
            submitCatalogForm(form);
          }, SEARCH_DEBOUNCE_MS);
          return;
        }
        submitCatalogForm(e.currentTarget);
      }}
      className="grid grid-cols-1 gap-4 md:grid-cols-[240px_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-8 md:gap-y-4"
    >
      <div className="md:col-start-2 md:row-start-1">
        <SearchBar />
      </div>

      <aside
        aria-label="Recipe filters"
        className="md:col-start-1 md:row-start-1 md:row-span-2 md:sticky md:top-6 md:self-start"
      >
        <FilterPanel
          isOpen={filterOpen}
          onToggle={() => setFilterOpen(!filterOpen)}
          availableTags={topTags}
          canFilterByUser={canFilterByUser}
          isSignedOut={isSignedOut}
        />
      </aside>

      <section
        aria-labelledby="recipes-heading"
        className="min-w-0 md:col-start-2 md:row-start-2"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h1
            id="recipes-heading"
            className="font-display text-2xl font-normal text-foreground"
          >
            Recipes
            {!pendingClientFilter && !queryError && (
              <>
                {" "}
                <span className="font-serif text-sm font-normal tracking-normal text-muted-foreground tabular-nums">
                  ({countLabel})
                </span>
              </>
            )}
          </h1>

          <SortControl />
        </div>

        {pendingClientFilter ? (
          <RecipesListSkeleton />
        ) : queryError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <p>{queryError.message}</p>
            </div>
            {queryError.code === "failed-precondition" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isRetrying}
                onClick={() => {
                  void revalidator.revalidate();
                }}
                className="bg-card text-foreground gap-1.5 shrink-0"
              >
                {isRetrying ? (
                  <>
                    <Spinner className="size-3.5" />
                    <span>Retrying...</span>
                  </>
                ) : (
                  "Try again"
                )}
              </Button>
            )}
          </div>
        ) : !recipes || recipes.length === 0 ? (
          <ViewTransition
            key="empty-results"
            default="none"
            enter="vt-recipe-card-enter"
            exit="vt-recipe-card-exit"
          >
            <div className="space-y-4 rounded-md border bg-card px-6 py-12 text-center shadow-xs">
              <div className="mx-auto flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                {activeQueryText ? (
                  <Sparkles aria-hidden="true" className="size-5" />
                ) : isEmptyLikedOnly ? (
                  <Heart aria-hidden="true" className="size-5" />
                ) : isEmptyMineOnly ? (
                  <ChefHat aria-hidden="true" className="size-5" />
                ) : (
                  <Search aria-hidden="true" className="size-5" />
                )}
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-foreground">
                  {activeQueryText
                    ? `No recipes found for "${activeQueryText}"`
                    : isEmptyLikedOnly
                      ? "No liked recipes yet"
                      : isEmptyMineOnly
                        ? "You haven't published any recipes yet"
                        : "No recipes match these filters"}
                </p>
                <p className="mx-auto max-w-md text-sm text-muted-foreground">
                  {activeQueryText
                    ? "Want Gemini to turn that into a fresh recipe?"
                    : isEmptyLikedOnly
                      ? "Tap the heart on any recipe to save your favorites here."
                      : isEmptyMineOnly
                        ? "Generate a recipe with Gemini and publish it to see it here."
                        : "Try adjusting or clearing your filters in the Filter panel."}
                </p>
              </div>
              {activeQueryText ? (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Button asChild size="sm">
                    <Link
                      to={`${href("/generate")}?ingredients=${encodeURIComponent(activeQueryText)}`}
                      prefetch="intent"
                    >
                      Generate a "{activeQueryText}" recipe
                    </Link>
                  </Button>
                </div>
              ) : (
                isEmptyMineOnly && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <Button asChild size="sm">
                      <Link to={href("/generate")} prefetch="intent">
                        Generate Recipe
                      </Link>
                    </Button>
                  </div>
                )
              )}
            </div>
          </ViewTransition>
        ) : (
          <>
            <ul className="group/item-group flex flex-col gap-3">
              {recipes.map((recipe: Recipe) => (
                <RecipeCard key={recipe.id} recipe={recipe} />
              ))}
            </ul>

            {hasMore && (
              <div className="mt-6 flex justify-center text-center">
                {currentLimit < MAX_RECIPES_LIMIT ? (
                  isLoadingMore ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled
                      className="h-10 w-full sm:w-auto rounded-md bg-card px-6 shadow-xs disabled:opacity-100"
                    >
                      <Spinner className="size-4" />
                      <span>Loading recipes...</span>
                    </Button>
                  ) : (
                    <Button
                      asChild
                      variant="outline"
                      className="h-10 w-full sm:w-auto rounded-md bg-card px-6 shadow-xs hover:border-primary/40 hover:bg-accent/50"
                    >
                      <Link to={showMoreHref} replace preventScrollReset>
                        Show more recipes
                      </Link>
                    </Button>
                  )
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Showing the first {MAX_RECIPES_LIMIT} recipes.{" "}
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById("recipe-search");
                        el?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                        el?.focus();
                      }}
                      className="font-medium text-primary underline underline-offset-4 hover:text-primary/80"
                    >
                      Search or filter
                    </button>{" "}
                    to narrow down.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </Form>
  );
}
