/**
 * The admin screens. Their stylesheet (Tailwind and the admin theme) is attached
 * only while one of them is open, so it cannot change the public website and the public
 * website's styles cannot change them.
 */
import { Suspense, lazy, useEffect, useInsertionEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import styles from "@/index.css?inline";
import theme from "@/admin/theme/admin.css?inline";
import "@fontsource-variable/instrument-sans";
import { AdminRoute } from "@/components/AdminRoute";
import { SessionExpiryHandler } from "@/components/SessionExpiryHandler";
import { InlineLoading } from "@/components/ui/loading";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";

// Admin pages - lazy loaded to reduce initial bundle size
const AdminLayout = lazy(() => import("@/admin/AdminLayout").then(m => ({ default: m.AdminLayout })));
const AdminDashboard = lazy(() => import("@/admin/pages/AdminDashboard").then(m => ({ default: m.AdminDashboard })));
const AdminListings = lazy(() => import("@/admin/pages/AdminListings").then(m => ({ default: m.AdminListings })));
const AdminListingDetail = lazy(() => import("@/admin/pages/AdminListingDetail").then(m => ({ default: m.AdminListingDetail })));
const AdminLeads = lazy(() => import("@/admin/pages/AdminLeads").then(m => ({ default: m.AdminLeads })));
const AdminVisits = lazy(() => import("@/admin/pages/AdminVisits").then(m => ({ default: m.AdminVisits })));
const AdminPartners = lazy(() => import("@/admin/pages/AdminPartners").then(m => ({ default: m.AdminPartners })));
const AdminLocalities = lazy(() => import("@/admin/pages/AdminLocalities"));
const AdminAnalytics = lazy(() => import("@/admin/pages/AdminAnalytics").then(m => ({ default: m.AdminAnalytics })));
const AdminLogin = lazy(() => import("@/admin/pages/AdminLogin").then(m => ({ default: m.AdminLogin })));
const AdminBlogs = lazy(() => import("@/admin/pages/AdminBlogs").then(m => ({ default: m.AdminBlogs })));
const AdminBlogEditor = lazy(() => import("@/admin/pages/AdminBlogEditor").then(m => ({ default: m.AdminBlogEditor })));

function Loading({ text }: { text: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <InlineLoading text={text} />
    </div>
  );
}

export default function Console() {
  const { pathname } = useLocation();
  useInsertionEffect(() => {
    const sheet = document.createElement("style");
    sheet.dataset.area = "console";
    sheet.textContent = `${styles}\n${theme}`;
    document.head.appendChild(sheet);
    return () => {
      sheet.remove();
      document.documentElement.classList.remove("dark", "light");
      document.documentElement.style.colorScheme = "";
    };
  }, []);
  // A block body: newer browsers return a Promise from scrollTo, which React would try to call.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="kosmix-theme">
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <SessionExpiryHandler />
        <Routes>
        {/* Admin Routes - Lazy loaded */}
        <Route 
          path="/admin/login" 
          element={
            <Suspense fallback={<Loading text="Loading admin login..." />}>
              <AdminLogin />
            </Suspense>
          } 
        />
        <Route 
          path="/admin" 
          element={
            <AdminRoute>
              <Suspense fallback={<Loading text="Loading admin panel..." />}>
                <AdminLayout />
              </Suspense>
            </AdminRoute>
          }
        >
          <Route 
            index 
            element={
              <Suspense fallback={<InlineLoading text="Loading dashboard..." />}>
                <AdminDashboard />
              </Suspense>
            } 
          />
          <Route 
            path="analytics" 
            element={
              <Suspense fallback={<InlineLoading text="Loading analytics..." />}>
                <AdminAnalytics />
              </Suspense>
            } 
          />
          <Route 
            path="listings" 
            element={
              <Suspense fallback={<InlineLoading text="Loading listings..." />}>
                <AdminListings />
              </Suspense>
            } 
          />
          <Route 
            path="listings/:listingId" 
            element={
              <Suspense fallback={<InlineLoading text="Loading listing details..." />}>
                <AdminListingDetail />
              </Suspense>
            } 
          />
          <Route 
            path="partners" 
            element={
              <Suspense fallback={<InlineLoading text="Loading partners..." />}>
                <AdminPartners />
              </Suspense>
            } 
          />
          <Route 
            path="localities" 
            element={
              <Suspense fallback={<InlineLoading text="Loading localities..." />}>
                <AdminLocalities />
              </Suspense>
            } 
          />
          <Route 
            path="leads" 
            element={
              <Suspense fallback={<InlineLoading text="Loading leads..." />}>
                <AdminLeads />
              </Suspense>
            } 
          />
          <Route 
            path="visits" 
            element={
              <Suspense fallback={<InlineLoading text="Loading visits..." />}>
                <AdminVisits />
              </Suspense>
            } 
          />
          <Route
            path="blogs"
            element={
              <Suspense fallback={<InlineLoading text="Loading blogs..." />}>
                <AdminBlogs />
              </Suspense>
            }
          />
          <Route
            path="blogs/new"
            element={
              <Suspense fallback={<InlineLoading text="Loading blog editor..." />}>
                <AdminBlogEditor />
              </Suspense>
            }
          />
          <Route
            path="blogs/:blogId/edit"
            element={
              <Suspense fallback={<InlineLoading text="Loading blog editor..." />}>
                <AdminBlogEditor />
              </Suspense>
            }
          />
        </Route>

          <Route path="*" element={<p className="p-8">This page does not exist. <a className="underline" href="/">Go to the website</a></p>} />
        </Routes>
      </TooltipProvider>
    </ThemeProvider>
  );
}
