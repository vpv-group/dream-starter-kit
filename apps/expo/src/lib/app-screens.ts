import { modNativeScreens } from "~/mod/registry.generated";

/** Kit screens that share their path with a website page. */
const KIT_SCREENS = [/^\/profile$/, /^\/workspaces$/, /^\/invite\/[^/]+$/];

/**
 * Whether this app has a screen for a website path. An auth email link that
 * leads anywhere else is finished on the website instead.
 */
export function hasScreen(path: string): boolean {
  const pathname = path.split(/[?#]/)[0] ?? "";
  return (
    pathname in modNativeScreens || KIT_SCREENS.some((re) => re.test(pathname))
  );
}
