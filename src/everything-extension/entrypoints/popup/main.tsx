import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@cn/features/query/queryClient";
import { SystemTheme } from "@cn/ui/SystemTheme";
import "../../assets/tailwind.css";
import { initUiAnalytics } from "../../utils/analytics";
import { ON_ANDROID } from "../../utils/platform";
import { PopupApp } from "./App";

initUiAnalytics();
document.documentElement.classList.toggle("cn-android", ON_ANDROID);

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <SystemTheme />
    <PopupApp />
  </QueryClientProvider>,
);
