import { getBranding } from "~/lib/payload";
import { NotificationPreview } from "./NotificationPreview";

/**
 * Server half of the preview field: reads the app's name from Theme
 * Settings → Branding, then renders the live client preview.
 */
export async function NotificationPreviewField() {
  const { appName } = await getBranding();
  return <NotificationPreview appName={appName} />;
}
