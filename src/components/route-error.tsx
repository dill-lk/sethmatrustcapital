import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const message = error instanceof Error ? error.message : "Unknown error";
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-lg font-semibold">This page could not load</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {/forbidden|unauthorized/i.test(message)
          ? "Your session has ended or this account has no access. Sign in again."
          : "The data could not be read just now. Nothing was lost; try again in a moment."}
      </p>
      <Button
        className="mt-5"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-lg font-semibold">Not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">That security is not in the list recorded from the exchange.</p>
      <Button asChild className="mt-5">
        <Link to="/dashboard">Back to the dashboard</Link>
      </Button>
    </div>
  );
}
