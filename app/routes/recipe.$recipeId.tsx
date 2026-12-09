import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/recipe.$recipeId";
import RecipeDetail from "@/components/Recipe";
import type { Recipe } from "@/firebase/data";

export const handle = { hideHeader: true };

// TODO(codelab): Export `headers({ loaderHeaders, errorHeaders })` to forward
// `Cache-Control` only when `errorHeaders` is absent.

export function meta({ loaderData }: Route.MetaArgs) {
  const title = loaderData?.recipe?.title || "Recipe";
  return [
    { title: `${title} - Friendly Meals` },
    { name: "description", content: `View recipe: ${title}` },
  ];
}

// TODO(codelab): Server-render the recipe by loading `params.recipeId` with `getRecipe()`.
export async function loader(): Promise<
  ReturnType<typeof data<{ recipe: Recipe; isLiked: boolean }>>
> {
  throw data(
    "TODO(codelab): Implement loader in app/routes/recipe.$recipeId.tsx.",
    { status: 501 }
  );
}

// TODO(codelab): Export `clientLoader` (`clientLoader.hydrate = true as const`)
// to reuse `serverLoader()` on initial hydration via `consumeInitialHydration()`,
// query `getRecipe()` directly on SPA navigations, and resolve `isLiked` in parallel.

export function shouldRevalidate({
  currentParams,
  nextParams,
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod && formMethod.toLowerCase() !== "get") {
    return defaultShouldRevalidate;
  }
  if (currentUrl.href === nextUrl.href) {
    return defaultShouldRevalidate;
  }
  return currentParams.recipeId !== nextParams.recipeId;
}

// TODO(codelab): Implement `clientAction` for `like`, `rate`, and `delete` intents
// using browser Firebase Auth credentials from `await getUser()`.
export async function clientAction(): Promise<
  | Response
  | ReturnType<typeof data<{ ok: boolean; error: string }>>
  | { ok: boolean }
> {
  throw data(
    "TODO(codelab): Implement clientAction in app/routes/recipe.$recipeId.tsx.",
    { status: 501 }
  );
}

export default function RecipePage({ loaderData }: Route.ComponentProps) {
  const { recipe, isLiked } = loaderData;
  return <RecipeDetail recipe={recipe} isLiked={isLiked} />;
}
