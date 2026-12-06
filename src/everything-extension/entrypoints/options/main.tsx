import { createRoot } from "react-dom/client";
import { SystemTheme } from "@cn/ui/SystemTheme";
import "../../assets/tailwind.css";
import { initUiAnalytics } from "../../utils/analytics";
import { SettingsApp } from "./App";

initUiAnalytics();

createRoot(document.getElementById("root")!).render(
  <>
    <SystemTheme />
    <SettingsApp />
  </>,
);
