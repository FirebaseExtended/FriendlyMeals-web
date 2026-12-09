import { Form, href, Link, useNavigation } from "react-router";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export const handle = { hideHeaderActions: true };

export function meta() {
  return [{ title: "Sign Out - Friendly Meals" }];
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export async function clientAction() {
  // TODO(codelab): Wait for `await getUser()`, call `await signOutUser()`,
  // and `return redirect(href("/recipes"))`.
  return null;
}

export default function LogoutPage() {
  const navigation = useNavigation();
  const isSubmitting = navigation.state !== "idle";

  return (
    <div className="mx-auto my-12 max-w-md rounded-md border bg-card p-6 text-center shadow-xs space-y-4">
      <div className="space-y-1.5">
        <h1 className="font-display text-3xl font-normal text-foreground">
          Sign out?
        </h1>
        <p className="text-sm text-muted-foreground">
          You&apos;ll need to sign in again to generate, publish, like, or rate
          recipes.
        </p>
      </div>
      <Form
        method="post"
        className="flex flex-wrap items-center justify-center gap-3 pt-1"
      >
        <Button type="submit" disabled={isSubmitting} className="gap-1.5">
          {isSubmitting ? (
            <>
              <Spinner className="size-4" />
              <span>Signing out...</span>
            </>
          ) : (
            "Sign out"
          )}
        </Button>
        <Button asChild variant="outline">
          <Link to={href("/recipes")} prefetch="intent">
            Cancel
          </Link>
        </Button>
      </Form>
    </div>
  );
}
