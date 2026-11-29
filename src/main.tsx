import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/800.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./styles/tokens.css";
import "./styles/app.css";
import { App } from "./App";
import { Landing } from "./Landing";
import { installCapture } from "./lib/evidence";

installCapture();
const isApp = location.pathname.startsWith("/app");
createRoot(document.getElementById("app")!).render(<StrictMode>{isApp ? <App /> : <Landing />}</StrictMode>);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  // Hand the worker every same-origin file this page has loaded, so a reload works offline.
  navigator.serviceWorker.ready.then((reg) => {
    const send = () => reg.active?.postMessage({ precache: performance.getEntriesByType("resource").map((r) => r.name).concat(location.href) });
    send();
    setTimeout(send, 8000); // after the text-recognition engine has loaded
  });
}
