// Stakeholder prototype entry: load (or build) the demo data, then start the real app and the tour / guide on top.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "../../src/App.tsx";
import "@fontsource/urbanist/400.css";
import "@fontsource/urbanist/500.css";
import "@fontsource/urbanist/600.css";
import "@fontsource/urbanist/700.css";
import "../../src/styles/tokens.css";
import "../../src/index.css";
import { mountGuide } from "./guide";
import { loadDb, resetDb } from "./mock-data";
import { seedDemo } from "./seed";

const boot = document.getElementById("boot")!;
const say = (m: string) => { const el = document.getElementById("boot-msg"); if (el) el.textContent = m; };

async function start() {
  try { localStorage.setItem("amp.entity", "Conference"); } catch { /* storage blocked */ }
  if (!loadDb()) {
    try { await seedDemo(say); }
    catch (e) { resetDb(); throw e; }
  }
  boot.remove();
  const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
  mountGuide();
}
start().catch((e) => { say(`The demo data could not be prepared: ${e instanceof Error ? e.message : String(e)}`); console.error(e); });
