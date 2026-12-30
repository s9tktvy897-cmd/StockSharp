import "@fontsource-variable/libre-franklin/wght.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/screens.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { RequestError } from "./api/client";
import { App } from "./App";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 2 && error instanceof RequestError && (error.status === 0 || error.status >= 502),
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
if (import.meta.env.PROD) registerSW({
  immediate: true,
  // An app on a home screen stays open for days, so it looks for a new version whenever it comes back into view.
  onRegisteredSW(_url, worker) {
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void worker?.update().catch(() => undefined));
  },
});
