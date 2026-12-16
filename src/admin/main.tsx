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
