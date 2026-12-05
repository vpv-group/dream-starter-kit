/**
 * Kit UI surface that Plate's local `components/ui/*` adapters re-export.
 * After `pnpm plate:sync` (shadcn overwrite), restore those thin re-exports
 * from `adapters/restore-kit-ui.sh` so Notes keeps sharing the app's shadcn
 * theme (light/dark) instead of forked Plate copies of Button/Dialog/etc.
 */
export const KIT_UI_ADAPTERS = [
  "avatar",
  "button",
  "checkbox",
  "dialog",
  "dropdown-menu",
  "input",
  "popover",
  "select",
  "separator",
  "tooltip",
] as const;

export type KitUiAdapter = (typeof KIT_UI_ADAPTERS)[number];
