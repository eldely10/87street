import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import "../index.css";
import { CatalogProvider } from "@/catalog/CatalogProvider";
import { localCatalog } from "@/catalog/local";
import AdminApp from "./AdminApp";
import { ADMIN_BASE } from "./paths";

// The 87 Street admin, its own page (admin/index.html) beside the storefront
// (index.html). Everything outside /admin goes back to the store.
// Hosts that answer every unknown path with the store page send deep links
// (/admin/products/…) through it; the store page saves the path and loads
// /admin/, and the admin picks it up here.
try {
  const wanted = sessionStorage.getItem("87:admin-path");
  sessionStorage.removeItem("87:admin-path");
  if (wanted?.startsWith(`${ADMIN_BASE}/`) && location.pathname.replace(/\/$/, "") === ADMIN_BASE) history.replaceState(null, "", wanted);
} catch {
  // Storage unavailable: start at the overview.
}

const router = createBrowserRouter([
  { path: `${ADMIN_BASE}/*`, element: <AdminApp /> },
  { path: "*", element: <Navigate to={ADMIN_BASE} replace /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* The admin reads everything it needs itself; the storefront catalogue is only a stand-in here. */}
    <CatalogProvider catalog={localCatalog}>
      <RouterProvider router={router} />
    </CatalogProvider>
  </StrictMode>,
);
