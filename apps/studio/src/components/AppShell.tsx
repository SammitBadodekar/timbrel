/** Shared Radix primitives own the data-state enter/exit animations. */
import { useEffect, useState } from "react";
import { Link, Outlet, useMatches } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronsUpDown,
  Download,
  Library as LibraryIcon,
  LogOut,
  Receipt,
  Settings2,
} from "lucide-react";
import { api } from "../lib/api";
import { meQuery, songsQuery } from "../lib/queries";
import { signOut } from "../lib/auth";
import { useLiveUpdates } from "../lib/live";
import {
  consumeFreshPlanIntent,
  hasFreshPlanIntent,
  openPaywall,
  usePlan,
} from "../lib/billing";
import { soundsEnabled, setSoundsEnabled } from "../lib/feedback";
import { Logo, LogoMark } from "./brand/Logo";
import { Paywall } from "./billing/Paywall";
import { PlanCard } from "./library/PlanCard";
import TransportDock from "./TransportDock";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { PHONE, RAIL, useMedia } from "./library/useMedia";
import "../assets/screens/library.css";

function Sidebar() {
  const { data: me } = useQuery(meQuery),
    { data: songs } = useQuery(songsQuery),
    { plan } = usePlan();
  const [sounds, setSounds] = useState(soundsEnabled),
    [error, setError] = useState(""),
    [opening, setOpening] = useState(false);
  const managePlan = async () => {
    setError("");
    setOpening(true);
    try {
      const { url } = await api.portal();
      window.location.assign(url);
    } catch {
      setError("We couldn’t open your billing page. Try again in a moment.");
    } finally {
      setOpening(false);
    }
  };
  const ready = (songs?.songs || []).filter((s) => s.status === "ready");
  const name = me?.user.name || me?.user.email || "";
  // One DOM for every width (library.css restyles it): desktop sidebar,
  // tablet 72 px icon rail, phone top app bar + bottom tab bar. Only the menu
  // sides need JS.
  const phone = useMedia(PHONE),
    rail = useMedia(RAIL);
  const navSide = phone ? "top" : "right";
  return (
    <aside className="tb-sidebar">
      <Link to="/" className="tb-brand" aria-label="Timbrel library">
        <span className="tb-brand-full">
          <Logo size={22} />
        </span>
        <LogoMark size={28} className="tb-brand-mark" />
      </Link>
      <nav className="tb-nav" aria-label="Main navigation">
        <Link
          to="/"
          activeOptions={{ exact: true }}
          activeProps={{ "data-active": true, "aria-current": "page" }}
          className="tb-nav-item"
        >
          <LibraryIcon size={16} strokeWidth={1.75} />
          <span className="tb-nav-label">Library</span>
          {!!songs?.songs.length && (
            <span
              className="tb-nav-count"
              aria-label={`${songs.songs.length} songs`}
            >
              {songs.songs.length}
            </span>
          )}
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger className="tb-nav-item">
            <Download size={16} strokeWidth={1.75} />
            <span className="tb-nav-label">Exports</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={navSide}
            align={phone ? "center" : "start"}
            className="lib-menu tb-exports"
          >
            <DropdownMenuLabel className="tb-menu-note ph-mask">
              Export stems or a mix from a song’s mixer.
            </DropdownMenuLabel>
            {ready.slice(0, 6).map((s) => (
              <DropdownMenuItem key={s.id} asChild>
                <Link to="/songs/$songId" params={{ songId: s.id }}>
                  {s.title}
                </Link>
              </DropdownMenuItem>
            ))}
            {!ready.length && (
              <DropdownMenuLabel className="tb-menu-note ph-mask">
                Nothing to export yet.
              </DropdownMenuLabel>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger className="tb-nav-item">
            <Settings2 size={16} strokeWidth={1.75} />
            <span className="tb-nav-label">Settings</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={navSide}
            align={phone ? "end" : "start"}
            className="lib-menu"
          >
            <DropdownMenuCheckboxItem
              checked={sounds}
              onCheckedChange={(enabled) => {
                setSounds(enabled);
                setSoundsEnabled(enabled);
              }}
            >
              Interface sounds
            </DropdownMenuCheckboxItem>
            {plan?.tier === "pro" && !plan.period ? (
              // Pro we gave the account: there is no subscription behind it.
              <DropdownMenuLabel className="tb-menu-note">
                Pro is free on this account, so there’s no billing to manage.
              </DropdownMenuLabel>
            ) : plan?.tier === "pro" ? (
              <DropdownMenuItem
                disabled={opening}
                onSelect={(e) => {
                  // Stay open until the billing page takes over.
                  e.preventDefault();
                  void managePlan();
                }}
              >
                <Receipt size={15} />
                {opening ? "Opening…" : "Manage plan"}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => openPaywall({ origin: "upgrade" })}>
                <Receipt size={15} />
                Upgrade to Pro
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
      <PlanCard />
      {error && (
        <p className="tb-sidebar-error" role="alert">
          {error}
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger className="tb-account" aria-label="Account menu">
          <span className="tb-avatar" aria-hidden="true">
            {name[0]?.toUpperCase() || "·"}
          </span>
          <span className="tb-account-name ph-mask">{me?.user.name || "Account"}</span>
          <ChevronsUpDown size={14} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={phone ? "bottom" : rail ? "right" : "top"}
          align={phone || rail ? "end" : "start"}
          className="lib-menu tb-account-menu"
        >
          <DropdownMenuLabel className="tb-menu-note ph-mask">
            {me?.user.email}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => void signOut().catch((e) => setError(e.message))}
          >
            <LogOut size={15} />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </aside>
  );
}

/**
 * `?plan=` from the landing page: the free song still comes first. Pro users
 * have nothing to buy; Free users with the free song keep the preference for
 * later; Free users who used it see the paywall with that period selected.
 */
function usePlanIntent() {
  const { plan } = usePlan();
  useEffect(() => {
    if (!plan || !hasFreshPlanIntent()) return;
    consumeFreshPlanIntent();
    if (plan.tier === "free" && !plan.freeSongAvailable)
      openPaywall({ origin: "param" });
  }, [plan]);
}

export function AppShell() {
  usePlanIntent();
  useLiveUpdates();
  // The mixer is full-bleed with its own top bar (board 04); no sidebar there.
  // Follows the page on screen, not the address: the address changes first, and
  // the library would lose its shell while the song page is still loading.
  const studio = useMatches({
    select: (matches) => matches.some((m) => m.routeId === "/_authenticated/songs/$songId"),
  });
  if (studio)
    return (
      <>
        <main className="studio-main">
          <Outlet />
        </main>
        <TransportDock />
        <Paywall />
      </>
    );
  return (
    <div className="tb-shell">
      <Sidebar />
      <main className="tb-main">
        <Outlet />
      </main>
      <Paywall />
    </div>
  );
}
