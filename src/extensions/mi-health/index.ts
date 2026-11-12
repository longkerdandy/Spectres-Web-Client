import { HeartPulse } from "lucide-react";
import { defineExtension, defineLocales } from "../types";
import MiHealthPage from "./mi-health-page";

export default defineExtension({
  id: "mi_health",
  contributes: {
    navItems: [
      { id: "mi_health", labelKey: "nav.title", icon: HeartPulse },
    ],
    views: [{ id: "mi_health", component: MiHealthPage }],
    locales: defineLocales(
      import.meta.glob("./locales/*.json", {
        eager: true,
        import: "default",
      }),
    ),
  },
});
