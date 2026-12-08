"use client";

import type { CSSProperties, ReactNode } from "react";
import { useEffect } from "react";
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  X,
} from "lucide-react";
import { createPortal } from "react-dom";
import { toast, Toaster } from "sonner";

import type { SettingsUi } from "../web/views/settings";

/** Joins class names (admin code can't use `cn` from @acme/ui). */
function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * The CRM settings drawn the way Payload draws its own admin: its field,
 * group, tabs, table, checkbox, radio, pill, button and drawer markup (the
 * class names @payloadcms/ui renders, styled by the admin's own stylesheet
 * and theme variables), so the module's page reads as one Payload form.
 *
 * Markup, not @payloadcms/ui components: a module resolves its own copy of
 * that package (a different peer set from the app's), and Payload's
 * components need the app's React contexts. Class names are Payload 3's.
 */

/**
 * Payload's `formInput` mixin, for controls it has no plain class for. Its
 * SCSS `base()` sizes compile to px (base(1) = 20px), so these are px too:
 * `var(--base)` scales with the root font size, which shrinks on phones.
 */
const INPUT =
  "w-full dark:[color-scheme:dark] rounded-[var(--style-radius-s)] border border-solid border-[var(--theme-elevation-150)] bg-[var(--theme-input-bg)] font-[family-name:var(--font-body)] text-[1rem] leading-[20px] text-[var(--theme-elevation-800)] shadow-[0_2px_2px_-1px_rgba(0,0,0,0.1)] outline-none transition-[border-color,box-shadow,background-color] duration-100 hover:border-[var(--theme-elevation-250)] focus:border-[var(--theme-elevation-400)] disabled:cursor-not-allowed disabled:shadow-none disabled:border-[var(--theme-elevation-150)] disabled:bg-[var(--theme-elevation-100)] disabled:text-[var(--theme-elevation-400)]";

/**
 * A section inside the Company CRM tabs: Payload's Group field, with even
 * padding between sections (Payload's own adjacent-group rule drops the
 * second group's top padding, which crowds titles under the divider).
 */
const SECTION =
  "field-type group-field group-field--top-level group-field--within-tab py-[calc(var(--base)*1.5)]! first:pt-0! last:pb-0!";

const BUTTON_STYLE = {
  primary: "btn--style-primary",
  secondary: "btn--style-secondary",
  ghost: "btn--style-subtle",
  danger: "btn--style-error",
} as const;

function PayloadButton({
  variant = "primary",
  size = "md",
  icon,
  iconOnly,
  ariaLabel,
  onClick,
  disabled,
  children,
  className,
  style,
}: Parameters<SettingsUi["Button"]>[0] & {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={iconOnly ? ariaLabel : undefined}
      disabled={disabled}
      onClick={onClick}
      style={style}
      className={cn(
        "btn btn--icon-style-without-border btn--withoutPopup btn--no-margin",
        size === "sm" ? "btn--size-small" : "btn--size-medium",
        icon ? "btn--icon btn--icon-position-left" : null,
        iconOnly && "btn--icon-only",
        iconOnly ? "btn--style-icon-label" : BUTTON_STYLE[variant],
        disabled && "btn--disabled",
        className,
      )}
    >
      <span className="btn__content">
        {children && !iconOnly ? (
          <span className="btn__label">{children}</span>
        ) : null}
        {icon ? (
          <span className="btn__icon [&>svg]:size-[calc(var(--base)*0.8)]">
            {icon}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function Description({ id, children }: { id?: string; children: ReactNode }) {
  return (
    // Payload's .field-description is a flex box: one child keeps the
    // spaces between text and inline elements.
    <div id={id} className="field-description">
      <span>{children}</span>
    </div>
  );
}

function NativeSelect({
  id,
  ariaLabel,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  compact,
}: Parameters<SettingsUi["SelectField"]>[0]) {
  return (
    <div className="relative w-full">
      <select
        id={id}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          INPUT,
          "cursor-pointer appearance-none",
          compact
            ? "h-[calc(var(--base)*1.5)] py-0 pr-[calc(var(--base)*1.6)] pl-[calc(var(--base)*0.5)]"
            : "h-[40px] py-[8px] pr-[40px] pl-[15px]",
        )}
      >
        {value === "" || !options.some((o) => o.value === value) ? (
          <option value="" disabled>
            {placeholder ?? "Select a value"}
          </option>
        ) : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-[var(--theme-elevation-500)]",
          compact
            ? "right-[calc(var(--base)*0.4)]"
            : "right-[calc(var(--base)*0.6)]",
        )}
      />
    </div>
  );
}

function FieldWrap({
  type,
  wide,
  className,
  children,
}: {
  type: string;
  wide?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "field-type mb-[var(--spacing-field,var(--base))]",
        type,
        wide && "sm:col-span-2",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Checkbox({
  id,
  checked,
  onChange,
  disabled,
  label,
  describedBy,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: ReactNode;
  describedBy?: string;
}) {
  return (
    <div
      className={cn(
        "checkbox-input",
        checked && "checkbox-input--checked",
        disabled && "checkbox-input--read-only",
      )}
    >
      <div className="checkbox-input__input">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="checkbox-input__icon check">
          <svg
            className="icon icon--check"
            viewBox="0 0 20 20"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden
          >
            <path
              className="stroke"
              d="M15.3333 6.00001L8.00001 13.3333L4.66667 10"
              strokeLinecap="square"
            />
          </svg>
        </span>
      </div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
    </div>
  );
}

function Drawer({
  title,
  description,
  onClose,
  footer,
  wide,
  children,
}: Parameters<SettingsUi["Dialog"]>[0]) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return createPortal(
    <div
      className="drawer drawer--is-open crm-admin-settings"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{ inset: 0, width: "100%", zIndex: 100 }}
    >
      <div className="drawer__blur-bg" />
      <button
        type="button"
        className="drawer__close"
        aria-label="Close"
        onClick={onClose}
      >
        Close
      </button>
      <div
        className="drawer__content"
        style={{
          width: wide
            ? "min(calc(100% - var(--gutter-h)), 860px)"
            : "min(calc(100% - var(--gutter-h)), 640px)",
        }}
      >
        <div className="drawer__content-children">
          <div className="gutter gutter--left gutter--right">
            <div className="drawer__header">
              <h2 className="drawer__header__title">{title}</h2>
              <button
                type="button"
                className="drawer__header__close"
                aria-label="Close"
                onClick={onClose}
              >
                <X className="size-5" strokeWidth={1.25} />
              </button>
            </div>
            {description ? (
              <div className="field-description mb-[var(--base)]">
                <span>{description}</span>
              </div>
            ) : null}
            {children}
            <div className="flex flex-wrap justify-end gap-[calc(var(--base)*0.5)] pt-[calc(var(--base)*0.5)] pb-[calc(var(--base)*2)]">
              {footer}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The kit wraps module settings in `.mod-admin-settings`, which gives app UI
 * the essentials of Tailwind's preflight in `@layer base`. That layer comes
 * after Payload's `payload-default`, so it would strip the borders,
 * backgrounds, heading sizes and margins Payload gives its own markup. This
 * rolls those properties back (`revert-layer`) to Payload's values for the
 * CRM's subtree (doubled class: it must outrank the kit's rule). Tailwind
 * utilities still apply on top.
 */
export const PAYLOAD_SCOPE_CSS = `@layer base {
  .crm-admin-settings.crm-admin-settings,
  .crm-admin-settings.crm-admin-settings *,
  .crm-admin-settings.crm-admin-settings ::before,
  .crm-admin-settings.crm-admin-settings ::after {
    box-sizing: revert-layer;
    border: revert-layer;
    font: revert-layer;
    color: revert-layer;
    background-color: revert-layer;
    cursor: revert-layer;
    margin: revert-layer;
    padding: revert-layer;
    list-style: revert-layer;
  }
  /* Section actions (a picker beside a button): medium-height buttons. */
  .crm-admin-settings .crm-actions .btn {
    --btn-padding-block-start: calc(var(--base) * 0.2);
    --btn-padding-block-end: calc(var(--base) * 0.2);
  }
}`;

export const payloadSettingsUi: SettingsUi = {
  Nav: ({ items, current, onSelect }) => (
    <div className="tabs-field__tabs-wrap">
      <div
        className="tabs-field__tabs"
        role="tablist"
        aria-label="Settings sections"
      >
        {items.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={current === s.id}
            onClick={() => onSelect(s.id)}
            className={cn(
              "tabs-field__tab-button",
              current === s.id && "tabs-field__tab-button--active",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  ),
  // Payload's Tabs field: tabs edge to edge with the form, the current
  // section below them.
  Layout: ({ nav, children }) => (
    <div className="field-type tabs-field mt-0!">
      {nav}
      <div className="tabs-field__content-wrap" role="tabpanel">
        {children}
      </div>
    </div>
  ),
  // Payload's Group field: a titled band between full-width rules.
  Section: ({ title, description, actions, footer, children }) => (
    <div className={SECTION}>
      <div className="group-field__wrap">
        <div className="group-field__header mb-0! flex-wrap justify-between">
          <header className="min-w-0 flex-[1_1_20rem]">
            <h4 className="group-field__title">{title}</h4>
            {description ? <Description>{description}</Description> : null}
          </header>
          {actions ? (
            <div className="crm-actions flex flex-wrap items-center gap-[calc(var(--base)*0.5)]">
              {actions}
            </div>
          ) : null}
        </div>
        {children ? (
          <div className="mt-[var(--base)] [&>*:last-child]:mb-0!">
            {children}
          </div>
        ) : null}
        {footer ? (
          <div className="field-description mt-[calc(var(--base)*0.75)] flex flex-col gap-[calc(var(--base)*0.25)]">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  ),
  Stack: ({ children }) => <div>{children}</div>,
  Grid: ({ columns = 2, children }) => (
    <div
      className={cn(
        "grid gap-x-[var(--base)] gap-y-[var(--base)] [&>.field-type]:mb-0!",
        columns === 2 && "sm:grid-cols-2",
        // A nested grid's fields keep their own spacing.
        "[&_.grid]:col-span-full",
      )}
    >
      {children}
    </div>
  ),
  Note: ({ children }) => (
    <p className="mb-[var(--base)] text-[var(--theme-elevation-800)]">
      {children}
    </p>
  ),
  TextField: ({
    id,
    label,
    hint,
    value,
    onChange,
    placeholder,
    inputMode,
    onSave,
    narrow,
    wide,
  }) => (
    <FieldWrap type="text" wide={wide}>
      {label ? (
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
      ) : null}
      <div
        className={cn(
          "field-type__wrap flex items-stretch gap-[calc(var(--base)*0.5)]",
          narrow && "max-w-[20rem]",
        )}
      >
        <input
          id={id}
          type="text"
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // Inside Payload's document form: Enter must not submit it.
            if (e.key === "Enter") {
              e.preventDefault();
              onSave?.();
            }
          }}
          className="min-w-0 flex-1"
        />
        {onSave ? (
          <PayloadButton
            variant="secondary"
            onClick={onSave}
            className="shrink-0"
            style={{ height: 40 }}
          >
            Save
          </PayloadButton>
        ) : null}
      </div>
      {hint ? <Description id={`${id}-hint`}>{hint}</Description> : null}
    </FieldWrap>
  ),
  TextareaField: ({ id, label, value, onChange, rows = 4, wide }) => (
    <FieldWrap type="textarea" wide={wide}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="field-type__wrap">
        <textarea
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            INPUT,
            "block min-h-[80px] resize-y px-[15px] py-[8px]",
          )}
        />
      </div>
    </FieldWrap>
  ),
  SelectField: (p) => {
    if (!p.label) {
      return (
        <div className={cn("min-w-0", p.width)}>
          <NativeSelect {...p} />
        </div>
      );
    }
    return (
      <FieldWrap type="select" wide={p.wide}>
        <label className="field-label" htmlFor={p.id}>
          {p.label}
        </label>
        <div className="field-type__wrap">
          <NativeSelect {...p} />
        </div>
      </FieldWrap>
    );
  },
  ToggleField: ({ id, label, description, checked, onChange, disabled }) => (
    <FieldWrap
      type={cn(
        "checkbox",
        checked && "checkbox--checked",
        disabled && "checkbox--read-only",
      )}
    >
      <Checkbox
        id={id}
        label={label}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        describedBy={`${id}-description`}
      />
      <Description id={`${id}-description`}>{description}</Description>
    </FieldWrap>
  ),
  CheckboxField: ({ id, label, checked, onChange }) => (
    <FieldWrap type={cn("checkbox", checked && "checkbox--checked")}>
      <Checkbox id={id} label={label} checked={checked} onChange={onChange} />
    </FieldWrap>
  ),
  Button: (p) => <PayloadButton {...p} />,
  Badge: ({ children }) => (
    <span className="pill pill--style-light pill--size-small">
      <span className="pill__label">{children}</span>
    </span>
  ),
  Table: ({ children }) => (
    // `block!`: Tailwind also has a `table` utility (display: table).
    <div className="mb-0! block! table w-full [&_td]:min-w-0! [&_td]:align-middle! [&_th]:min-w-0! [&_th]:whitespace-nowrap">
      <table cellPadding={0} cellSpacing={0}>
        {children}
      </table>
    </div>
  ),
  THead: ({ children }) => <thead>{children}</thead>,
  TBody: ({ children }) => <tbody>{children}</tbody>,
  Tr: ({ className, muted, children }) => (
    <tr className={cn(muted && "text-[var(--theme-elevation-400)]", className)}>
      {children}
    </tr>
  ),
  Th: ({ className, children, colSpan }) => (
    <th className={className} colSpan={colSpan}>
      {children}
    </th>
  ),
  Td: ({ className, children, colSpan }) => (
    <td className={className} colSpan={colSpan}>
      {children}
    </td>
  ),
  Dialog: (p) => <Drawer {...p} />,
  Skeleton: ({ height }) => (
    <div className="shimmer-effect" style={{ height, width: "100%" }}>
      <div className="shimmer-effect__shine" />
    </div>
  ),
  Progress: ({ value }) => (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-[calc(var(--base)*0.4)] w-full overflow-hidden rounded-[var(--style-radius-s)] bg-[var(--theme-elevation-100)]"
    >
      <div
        className="h-full bg-[var(--theme-elevation-800)] transition-[width]"
        style={{ width: `${value}%` }}
      />
    </div>
  ),
  Empty: ({ title, description }) => (
    <div className="rounded-[var(--style-radius-m)] border border-dashed border-[var(--theme-elevation-150)] px-[var(--base)] py-[calc(var(--base)*2)] text-center">
      <h4 className="m-0">{title}</h4>
      <Description>{description}</Description>
    </div>
  ),
  ActionRow: ({ title, description, action, onClick, disabled }) => (
    <div className={SECTION}>
      <div className="flex flex-wrap items-center justify-between gap-[var(--base)]">
        <div className="min-w-0 flex-[1_1_20rem]">
          <h4 className="group-field__title">{title}</h4>
          <Description>{description}</Description>
        </div>
        <PayloadButton
          variant="secondary"
          onClick={onClick}
          disabled={disabled}
        >
          {action}
        </PayloadButton>
      </div>
    </div>
  ),
  toast: {
    success: (message, opts) => {
      toast.success(message, opts);
    },
    error: (message) => {
      toast.error(message);
    },
  },
};

/**
 * Save feedback styled as Payload's own toasts: the same Toaster setup as
 * @payloadcms/ui's ToastContainer (its class names, unstyled), on the
 * module's sonner (Payload's own toaster is a different sonner copy).
 */
export function PayloadToaster() {
  return (
    <Toaster
      className="payload-toast-container"
      closeButton
      duration={4000}
      expand={false}
      gap={8}
      offset="calc(var(--gutter-h) / 2)"
      position="bottom-right"
      visibleToasts={5}
      icons={{
        success: <CircleCheck className="size-5" />,
        error: <CircleAlert className="size-5" />,
        info: <Info className="size-5" />,
        warning: <TriangleAlert className="size-5" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          closeButton: "payload-toast-close-button",
          content: "toast-content",
          error: "toast-error",
          icon: "toast-icon",
          info: "toast-info",
          success: "toast-success",
          title: "toast-title",
          toast: "payload-toast-item",
          warning: "toast-warning",
        },
      }}
    />
  );
}
