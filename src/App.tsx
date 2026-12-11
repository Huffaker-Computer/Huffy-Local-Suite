import { useEffect } from "react";
import { useAppStore } from "./store/appStore";
import { Sidebar } from "./components/Sidebar";
import { ChatView } from "./components/ChatView";
import { ModelsView } from "./components/ModelsView";
import { DocumentsView } from "./components/DocumentsView";
import { PersonasView } from "./components/PersonasView";
import { SettingsView } from "./components/SettingsView";
import { McpView } from "./components/McpView";

export default function App() {
  const { ready, view, init, settings } = useAppStore();

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    const root = document.documentElement;
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = settings.theme === "dark" || (settings.theme === "system" && prefersDark);
    root.classList.toggle("dark", dark);
    root.style.colorScheme = dark ? "dark" : "light";
  }, [settings.theme]);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
        <p className="text-sm text-neutral-500">Loading Huffy Local Suite…</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <Sidebar />
      {view === "chat" && <ChatView />}
      {view === "models" && <ModelsView />}
      {view === "documents" && <DocumentsView />}
      {view === "personas" && <PersonasView />}
      {view === "mcp" && <McpView />}
      {view === "settings" && <SettingsView />}
    </div>
  );
}
