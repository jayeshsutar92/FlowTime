import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BarChart2,
  CalendarCheck2,
  CalendarDays,
  LogOut,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Sliders,
  Sparkles,
  Timer,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { cn } from "../lib/utils";
import api from "../services/api";

interface UserProfileSummary {
  id: number;
  username: string;
  email: string;
}

const PRIMARY_MOBILE_LINKS = [
  { name: "Timer", path: "/timer", icon: Timer },
  { name: "Dashboard", path: "/dashboard", icon: BarChart2 },
  { name: "Contributions", path: "/contributions", icon: CalendarCheck2 },
  { name: "AI Coach", path: "/coach", icon: Sparkles },
] as const;

export default function LeftSidebarDrawer() {
  const { isAuthenticated, isAdmin, userId, logout } = useAuth();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfileSummary | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);

  // Close drawer automatically on route navigation.
  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  // Clear cached profile summary when authenticated user changes.
  useEffect(() => {
    if (!isAuthenticated || !userId || userId !== loadedUserId) {
      setProfile(null);
      setLoadedUserId(null);
    }
  }, [isAuthenticated, userId, loadedUserId]);

  // Fetch profile metadata only when the drawer is opened for the current user.
  useEffect(() => {
    if (!isOpen || !isAuthenticated || !userId || loadedUserId === userId) {
      return;
    }

    let isCancelled = false;
    api
      .get<{ data?: UserProfileSummary }>("/me/")
      .then((res) => {
        if (isCancelled) return;
        const userData = res.data?.data;
        if (userData) {
          setProfile(userData);
          setLoadedUserId(userId);
        }
      })
      .catch(() => {
        // Keep fallback identity label if profile lookup fails silently.
      });

    return () => {
      isCancelled = true;
    };
  }, [isOpen, isAuthenticated, userId, loadedUserId]);

  // Allow dismissing the drawer with Escape.
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!isAuthenticated) {
    return null;
  }

  const displayName =
    profile?.username || profile?.email || (userId ? `Account #${userId}` : "Profile");
  const secondaryLabel =
    profile?.email && profile.email !== profile.username
      ? profile.email
      : isAdmin
        ? "Administrator"
        : "Signed in";

  const secondaryLinks = [
    { name: "Planner", path: "/planner", icon: CalendarDays },
    { name: "Focus Ambience", path: "/music", icon: Music },
    { name: "Presets", path: "/presets", icon: Sliders },
    ...(isAdmin ? [{ name: "Admin", path: "/admin", icon: Shield }] : []),
  ];

  const handleLogout = () => {
    setIsOpen(false);
    logout();
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-expanded={false}
          aria-controls="flowtime-left-drawer"
          aria-label="Open workspace sidebar"
          className="fixed left-2 md:left-2.5 top-[5.25rem] z-40 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-outline bg-surface/80 backdrop-blur-xl text-on-surface-variant hover:text-on-surface hover:border-primary/50 shadow-md transition-colors"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-background/60 backdrop-blur-sm"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        id="flowtime-left-drawer"
        aria-label="Workspace drawer"
        aria-hidden={!isOpen}
        className={cn(
          "fixed top-20 bottom-0 left-0 z-50 w-72 max-w-[85vw] border-r border-outline bg-surface/95 backdrop-blur-xl shadow-2xl flex flex-col justify-between transition-transform duration-200 ease-out pb-28",
          isOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"
        )}
      >
        <div className="p-4 space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-xs uppercase tracking-widest text-on-surface-variant">
              Workspace
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close workspace sidebar"
              className="rounded-lg p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>

          {/* Profile section with Logout positioned directly next to it */}
          <div className="rounded-2xl border border-outline bg-surface-container p-3.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/25 font-semibold text-sm">
                {profile?.username ? (
                  profile.username.charAt(0).toUpperCase()
                ) : (
                  <UserIcon className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-on-surface truncate">
                  {displayName}
                </p>
                <p className="text-[11px] text-on-surface-variant truncate">
                  {secondaryLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-outline bg-surface-container-high hover:border-error/40 hover:text-error px-2.5 py-1.5 text-xs font-medium text-on-surface-variant transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>

          <nav aria-label="Workspace tools" className="space-y-1.5">
            {secondaryLinks.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary/15 text-primary border border-primary/30 font-semibold"
                      : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </nav>

          {/* Compact fallback navigation on mobile viewports where TopNav links collapse */}
          <div className="md:hidden border-t border-outline pt-4">
            <span className="mb-2 block px-1 font-label-sm text-[11px] uppercase tracking-widest text-on-surface-variant">
              Navigate
            </span>
            <nav aria-label="Mobile navigation" className="space-y-1.5">
              {PRIMARY_MOBILE_LINKS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.path === "/timer"
                    ? location.pathname.startsWith("/timer")
                    : location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary/15 text-primary border border-primary/30 font-semibold"
                        : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.name}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      </aside>
    </>
  );
}
