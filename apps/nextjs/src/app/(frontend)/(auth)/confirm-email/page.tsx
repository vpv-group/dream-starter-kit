import { ConfirmEmail } from "~/components/auth/confirm-email";
import { env } from "~/env";
import { nativeAppInfo } from "~/lib/native-app-links";

// NATIVE_* are read per request, so setting them needs no rebuild.
export const dynamic = "force-dynamic";

/** Where every auth email's link lands (see ConfirmEmail). */
export default function ConfirmEmailPage() {
  return <ConfirmEmail app={nativeAppInfo(env)} />;
}
