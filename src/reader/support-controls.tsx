import { ProjectSupport } from "@/components/project-support";
import { SupportBanner } from "@/components/support-banner";

// Keep the static export and browser hydration in sync.
export const supportControls = {
  "site-support": <ProjectSupport />,
  "site-support-banner": <SupportBanner />,
};
