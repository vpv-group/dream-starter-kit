import type { Payload, PayloadRequest, TypedUser } from "payload";

import { ThemePreviewBar } from "../theme/ThemePreviewBar";
import { AdminHeaderBar } from "./AdminHeaderBar";
import { HeaderBarsFit } from "./HeaderBarsFit";

/**
 * Everything above an admin page (the one `admin.components.header`), in one
 * wrapper: the "Previewing draft theme" bar, then the critical alert or
 * "Updates available" (AdminHeaderBar).
 *
 * The wrapper is what HeaderBarsFit measures, so the sidebar and the
 * assistant make room for whichever bars are showing. Add a new bar inside
 * it, not as another `header` entry.
 */
export function HeaderBars(props: {
  req?: PayloadRequest;
  payload: Payload;
  user?: TypedUser | null;
}) {
  return (
    <div className="kit-header-bars">
      <HeaderBarsFit />
      <ThemePreviewBar />
      <AdminHeaderBar {...props} />
    </div>
  );
}
