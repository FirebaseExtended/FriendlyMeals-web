import type { FC } from "react";
import { href, useNavigation, useSearchParams } from "react-router";
import { Select } from "@/components/ui/select";
import { parseSortParam } from "@/lib/recipes-catalog";

export const SortControl: FC = () => {
  const [searchParams] = useSearchParams();
  const navigation = useNavigation();
  const recipesPath = href("/recipes");

  const activeParams =
    navigation.location?.pathname === recipesPath
      ? (navigation.formData ?? new URLSearchParams(navigation.location.search))
      : searchParams;

  const rawQuery = activeParams.get("q");
  const hasQuery = Boolean(typeof rawQuery === "string" && rawQuery.trim());
  const rawSort = activeParams.get("sort");
  const parsedSort = parseSortParam(
    typeof rawSort === "string" ? rawSort : null
  );
  const selectValue =
    parsedSort && (hasQuery || parsedSort !== "newest") ? parsedSort : "";

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="recipe-sort"
        className="text-xs font-medium text-muted-foreground"
      >
        Sort
      </label>
      <Select
        id="recipe-sort"
        name="sort"
        value={selectValue}
        onChange={() => {}}
        className="h-8 w-auto rounded-md bg-card pl-2.5 pr-7 text-xs font-medium text-foreground md:text-xs"
      >
        {hasQuery ? (
          <>
            <option value="">Relevance</option>
            <option value="newest">Newest</option>
          </>
        ) : (
          <option value="">Newest</option>
        )}
        <option value="title">Alphabetical</option>
        <option value="rating">Rating</option>
        <option value="likes">Likes</option>
      </Select>
    </div>
  );
};
