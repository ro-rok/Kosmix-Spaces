import { Suspense, lazy, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { AuthProvider } from "@/contexts/AuthContext";
import { SafeAnalytics, SafeSpeedInsights } from "@/components/SafeAnalytics";
import { trackPageView } from "@/lib/analytics";
import Site from "@/site/Site";

// The admin screens load only when someone opens them.
const Console = lazy(() => import("@/console/Console"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => (error as { status?: number })?.status !== 401 && failureCount < 3,
      staleTime: 1000 * 60 * 5,
      gcTime: 1000 * 60 * 10,
    },
  },
});

function Areas() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    trackPageView(pathname, { search, hash });
  }, [pathname, search, hash]);
  if (!/^\/admin(\/|$)/.test(pathname)) return <Site />;
  return (
    <Suspense fallback={<p role="status" style={{ padding: 32 }}>Loading…</p>}>
      <Console />
    </Suspense>
  );
}

const App = () => (
  <HelmetProvider>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {/* No v7_startTransition: page transitions need the new page to be drawn synchronously. */}
        <BrowserRouter future={{ v7_relativeSplatPath: true }}>
          <Areas />
        </BrowserRouter>
        <SafeAnalytics />
        <SafeSpeedInsights />
      </AuthProvider>
    </QueryClientProvider>
  </HelmetProvider>
);

export default App;
