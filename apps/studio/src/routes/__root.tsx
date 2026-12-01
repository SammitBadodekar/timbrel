import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { TooltipProvider } from "../components/ui/tooltip";
export const Route = createRootRoute({
  component: () => (
    <TooltipProvider delayDuration={80}>
      <Outlet />
    </TooltipProvider>
  ),
  notFoundComponent: () => (
    <main className="error-page">
      <h1>This song took a different turn.</h1>
      <p className="subtle">That page does not exist.</p>
      <Link to="/">Back to your library</Link>
    </main>
  ),
  errorComponent: ({ error, reset }) => (
    <main className="error-page">
      <h1>We couldn’t open your workspace.</h1>
      <p role="alert" className="subtle">
        {error instanceof Error ? error.message : String(error)}
      </p>
      <button onClick={reset}>Try again</button>
    </main>
  ),
});
