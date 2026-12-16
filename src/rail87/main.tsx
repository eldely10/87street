import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./rail87.css";
import { Rail87 } from "./Rail87";

const mount = document.getElementById("rail87");
if (mount && window.__87) {
  createRoot(mount).render(
    <StrictMode>
      <Rail87 store={window.__87} />
    </StrictMode>,
  );
}
