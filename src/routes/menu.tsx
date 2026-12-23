import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useRef, useState, useEffect, useCallback, type ComponentType } from "react";
import { Home, Gamepad2, ShoppingCart, Layers, User } from "lucide-react";
import { InicioView } from "@/components/views/InicioView";
import { getCurrentUser } from "@/lib/auth";

function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      if (typeof window !== "undefined") {
        sessionStorage.removeItem("garza:chunk_reloaded");
      }
      return mod;
    } catch (err) {
      if (typeof window !== "undefined" && !sessionStorage.getItem("garza:chunk_reloaded")) {
        sessionStorage.setItem("garza:chunk_reloaded", "1");
        window.location.reload();
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}

const JugarView = lazyWithRetry(() => import("@/components/views/JugarView").then((m) => ({ default: m.JugarView })));
const TablasView = lazyWithRetry(() => import("@/components/views/TablasView").then((m) => ({ default: m.TablasView })));
const TiendaView = lazyWithRetry(() => import("@/components/views/TiendaView").then((m) => ({ default: m.TiendaView })));
const PerfilView = lazyWithRetry(() => import("@/components/views/PerfilView").then((m) => ({ default: m.PerfilView })));

type MenuTabName = "inicio" | "jugar" | "tablas" | "tienda" | "perfil";
const TAB_INDEX: Record<MenuTabName, number> = {
  inicio: 0,
  jugar: 1,
  tablas: 2,
  tienda: 3,
  perfil: 4,
};

type MenuSearch = {
  tab?: MenuTabName;
  needTablas?: number;
  returnTo?: string;
};

function TabLoadingFallback() {
  return (
    <div className="grid h-full w-full place-items-center text-white/60 text-sm font-bold">
      Cargando…
    </div>
  );
}

export const Route = createFileRoute("/menu")({
  validateSearch: (search: Record<string, unknown>): MenuSearch => {
    const rawTab = typeof search.tab === "string" ? search.tab.toLowerCase() : "";
    const tab = rawTab in TAB_INDEX ? (rawTab as MenuTabName) : undefined;
    const rawNeed = Number(search.needTablas);
    const needTablas = Number.isFinite(rawNeed) && rawNeed > 0 ? Math.min(20, Math.round(rawNeed)) : undefined;
    const rawReturn = typeof search.returnTo === "string" ? search.returnTo : undefined;
    const returnTo = rawReturn && rawReturn.startsWith("/") && !rawReturn.startsWith("//") ? rawReturn : undefined;
    return { tab, needTablas, returnTo };
  },
  head: () => ({
    meta: [
      { title: "Menú — Lotería La Garza" },
      { name: "description", content: "Elige tu modo de juego en Lotería La Garza." },
    ],
  }),
  component: MainTabsLayout,
});

function MainTabsLayout() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const initialIndex = search.tab ? (TAB_INDEX[search.tab as MenuTabName] ?? 0) : 0;
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState(initialIndex); // 0: Inicio, 1: Jugar, 2: Barajas, 3: Tienda, 4: Perfil
  const [mountedTabs, setMountedTabs] = useState<number[]>(() => {
    const init = new Set<number>([0, initialIndex]);
    if (initialIndex - 1 >= 0) init.add(initialIndex - 1);
    if (initialIndex + 1 <= 4) init.add(initialIndex + 1);
    return Array.from(init);
  });

  const markTabMounted = useCallback((index: number) => {
    setMountedTabs((prev) => {
      const next = new Set(prev);
      next.add(index);
      if (index - 1 >= 0) next.add(index - 1);
      if (index + 1 <= 4) next.add(index + 1);
      return next.size === prev.length ? prev : Array.from(next);
    });
  }, []);

  useEffect(() => {
    if (!search.tab) return;
    const target = TAB_INDEX[search.tab as MenuTabName] ?? 0;
    setActiveTab(target);
    markTabMounted(target);
    const timer = setTimeout(() => {
      if (!containerRef.current) return;
      containerRef.current.scrollTo({
        left: containerRef.current.clientWidth * target,
        behavior: "auto",
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [search.tab, markTabMounted]);

  useEffect(() => {
    const user = getCurrentUser();
    const isSessionActive = typeof window !== "undefined" && sessionStorage.getItem("garza:session_active") === "true";
    if (!user?.email && !isSessionActive) {
      navigate({ to: "/" });
    }
  }, [navigate]);

  // Sync scroll position with active tab
  const handleScroll = () => {
    if (!containerRef.current) return;
    const scrollLeft = containerRef.current.scrollLeft;
    const width = containerRef.current.clientWidth;
    const index = Math.round(scrollLeft / width);
    if (index !== activeTab && index >= 0 && index <= 4) {
      setActiveTab(index);
      markTabMounted(index);
    }
  };

  const scrollToTab = (index: number) => {
    setActiveTab(index);
    markTabMounted(index);
    if (!containerRef.current) return;
    const width = containerRef.current.clientWidth;
    containerRef.current.scrollTo({
      left: width * index,
      behavior: "auto"
    });
  };

  const bottomTabs = [
    { label: "Inicio", Icon: Home, index: 0, action: () => scrollToTab(0) },
    { label: "Jugar", Icon: Gamepad2, index: 1, action: () => scrollToTab(1) },
    { label: "Tablas", Icon: Layers, index: 2, action: () => scrollToTab(2) },
    { label: "Tienda", Icon: ShoppingCart, index: 3, action: () => scrollToTab(3) },
    { label: "Perfil", Icon: User, index: 4, action: () => scrollToTab(4) },
  ];

  return (
    <div className="flex flex-col min-h-[100dvh] w-full bg-[color:var(--brand-navy-deep)] overflow-hidden relative">
      {/* Background Gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-[color:var(--brand-cyan)]/20 to-[color:var(--brand-navy-deep)] pointer-events-none" />

      {/* Swipeable Views Container */}
      <div 
        ref={containerRef}
        onScroll={handleScroll}
        className="flex w-full h-[100dvh] overflow-x-auto snap-x snap-mandatory relative z-10 scrollbar-hide scroll-touch-x"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {/* Section 0: Inicio */}
        <div className="w-screen h-full shrink-0 snap-center overflow-hidden">
          <InicioView 
            onNavigateTienda={() => scrollToTab(3)}
            onNavigateTablas={() => scrollToTab(2)}
            onOpenSidebar={() => scrollToTab(4)}
            onOpenPlayModal={() => scrollToTab(1)}
          />
        </div>

        {/* Section 1: Jugar */}
        <div className="w-screen h-full shrink-0 snap-center overflow-hidden">
          {mountedTabs.includes(1) && (
            <Suspense fallback={<TabLoadingFallback />}>
              <JugarView />
            </Suspense>
          )}
        </div>

        {/* Section 2: Barajas */}
        <div className="w-screen h-full shrink-0 snap-center overflow-hidden">
          {mountedTabs.includes(2) && (
            <Suspense fallback={<TabLoadingFallback />}>
              <TablasView
                onBack={() => scrollToTab(0)}
                navigateToMenu={() => scrollToTab(0)}
                requiredTablas={search.needTablas}
                onReturnToVip={
                  search.returnTo
                    ? () => {
                        const [pathname, qs] = search.returnTo!.split("?");
                        const searchObj = qs ? Object.fromEntries(new URLSearchParams(qs)) : undefined;
                        navigate({ to: pathname as any, ...(searchObj ? { search: searchObj as any } : {}) });
                      }
                    : undefined
                }
              />
            </Suspense>
          )}
        </div>

        {/* Section 3: Tienda */}
        <div className="w-screen h-full shrink-0 snap-center overflow-hidden">
          {mountedTabs.includes(3) && (
            <Suspense fallback={<TabLoadingFallback />}>
              <TiendaView
                onBack={() => scrollToTab(0)}
              />
            </Suspense>
          )}
        </div>

        {/* Section 4: Perfil */}
        <div className="w-screen h-full shrink-0 snap-center overflow-hidden">
          {mountedTabs.includes(4) && (
            <Suspense fallback={<TabLoadingFallback />}>
              <PerfilView onNavigateTienda={() => scrollToTab(3)} />
            </Suspense>
          )}
        </div>
      </div>

      {/* Bottom Nav */}
      <nav className="surface-card fixed bottom-3 left-1/2 z-50 flex w-[calc(100%-1.5rem)] max-w-[27rem] -translate-x-1/2 justify-between rounded-3xl px-3 py-2 shadow-2xl border border-white/10">
        {bottomTabs.map(({ label, Icon, index, action }) => {
          const isActive = index !== -1 && activeTab === index;
          return (
            <button
              key={label}
              onClick={action}
              className={`flex flex-1 flex-col items-center gap-1 rounded-2xl py-1 text-[11px] font-bold hover:bg-white/5 active:scale-95 transition-all ${
                isActive ? "text-[color:var(--brand-gold)] scale-110 drop-shadow-[0_0_8px_rgba(255,215,0,0.5)]" : "text-white/50 hover:text-white"
              }`}
            >
              <Icon className="size-5" />
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}