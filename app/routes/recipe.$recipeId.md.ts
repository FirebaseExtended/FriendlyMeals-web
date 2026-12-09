/**
 * Componentless resource route serving raw Markdown at `/recipes/:recipeId.md`
 * for AI agents, CLI tools (`curl`), and direct downloads.
 */
// TODO(codelab): Load `params.recipeId` with `getRecipe()` and return
// `formatRecipeMarkdown(recipe)` with `Content-Type: text/markdown; charset=utf-8`.
export async function loader() {
  return new Response(
    "TODO(codelab): Implement loader in app/routes/recipe.$recipeId.md.ts.\n",
    {
      status: 501,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    }
  );
}
