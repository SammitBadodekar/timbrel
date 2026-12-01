import { createFileRoute } from "@tanstack/react-router";
import { requireAuth } from "../lib/auth";
import { AppShell } from "../components/AppShell";
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: requireAuth,
  component: AppShell,
});
