"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { createContext, useContext } from "react";

import { cn } from "@acme/ui";
import { Badge as UiBadge } from "@acme/ui/badge";
import { Button as UiButton } from "@acme/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Checkbox } from "@acme/ui/checkbox";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Dialog as UiDialog,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import { Progress as UiProgress } from "@acme/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { Skeleton as UiSkeleton } from "@acme/ui/skeleton";
import { Switch } from "@acme/ui/switch";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Table as UiTable,
} from "@acme/ui/table";
import { Textarea } from "@acme/ui/textarea";
import { toast as uiToast } from "@acme/ui/toast";

import { EmptyState } from "../components/primitives";

/**
 * The building blocks the CRM settings screens are made of. The settings
 * logic (settings.tsx) is written once against this interface; the app
 * renders it with shadcn (`shadcnSettingsUi`, the default) and the module's
 * page in /admin swaps in Payload's own admin components (src/admin), so
 * each looks native where it is shown.
 */
export interface SelectOption {
  value: string;
  label: string;
  /** Rendered before the label in the option list (e.g. a status dot). */
  icon?: ReactNode;
}

interface Cell {
  className?: string;
  children?: ReactNode;
  colSpan?: number;
}

export interface SettingsUi {
  /** The section switcher (General, Members & roles, …). */
  Nav: (p: {
    items: readonly { id: string; label: string; icon: LucideIcon }[];
    current: string;
    onSelect: (id: string) => void;
  }) => ReactNode;
  /** Lays the nav and the current section out. */
  Layout: (p: { nav: ReactNode; children: ReactNode }) => ReactNode;
  /** A titled box of settings. `flush`: the body is a table, edge to edge. */
  Section: (p: {
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    footer?: ReactNode;
    flush?: boolean;
    children?: ReactNode;
  }) => ReactNode;
  /** A stack of Sections. */
  Stack: (p: { children: ReactNode }) => ReactNode;
  /** A form's fields: one column, or two from small screens up. */
  Grid: (p: { columns?: 1 | 2; children: ReactNode }) => ReactNode;
  /** Plain, muted text inside a section. */
  Note: (p: { children: ReactNode }) => ReactNode;
  TextField: (p: {
    id: string;
    label?: string;
    hint?: ReactNode;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    inputMode?: "decimal" | "numeric" | "text";
    /** Renders a Save button beside the input; Enter saves too. */
    onSave?: () => void;
    /** Narrow input (numbers). */
    narrow?: boolean;
    wide?: boolean;
  }) => ReactNode;
  TextareaField: (p: {
    id: string;
    label: string;
    value: string;
    onChange: (v: string) => void;
    rows?: number;
    wide?: boolean;
  }) => ReactNode;
  SelectField: (p: {
    id: string;
    label?: string;
    ariaLabel?: string;
    value: string;
    onChange: (v: string) => void;
    options: SelectOption[];
    placeholder?: string;
    disabled?: boolean;
    /** Compact control inside a table row or a section's actions. */
    compact?: boolean;
    /** Width of a compact control, as a Tailwind class (`w-40`). */
    width?: string;
    wide?: boolean;
  }) => ReactNode;
  /** An on/off setting with a description. */
  ToggleField: (p: {
    id: string;
    label: string;
    description: string;
    checked: boolean;
    onChange: (v: boolean) => void;
    disabled?: boolean;
  }) => ReactNode;
  CheckboxField: (p: {
    id: string;
    label: string;
    checked: boolean;
    onChange: (v: boolean) => void;
  }) => ReactNode;
  Button: (p: {
    variant?: "primary" | "secondary" | "ghost" | "danger";
    size?: "sm" | "md";
    icon?: ReactNode;
    /** Icon-only button (needs ariaLabel). */
    iconOnly?: boolean;
    ariaLabel?: string;
    onClick?: () => void;
    disabled?: boolean;
    children?: ReactNode;
  }) => ReactNode;
  Badge: (p: { children: ReactNode }) => ReactNode;
  Table: (p: { children: ReactNode }) => ReactNode;
  THead: (p: { children: ReactNode }) => ReactNode;
  TBody: (p: { children: ReactNode }) => ReactNode;
  Tr: (p: {
    className?: string;
    muted?: boolean;
    children: ReactNode;
  }) => ReactNode;
  Th: (p: Cell) => ReactNode;
  Td: (p: Cell) => ReactNode;
  /** A modal editor. Rendered only while open; `onClose` closes it. */
  Dialog: (p: {
    title: string;
    description?: ReactNode;
    onClose: () => void;
    footer: ReactNode;
    wide?: boolean;
    children: ReactNode;
  }) => ReactNode;
  Skeleton: (p: { height: number }) => ReactNode;
  Progress: (p: { value: number }) => ReactNode;
  Empty: (p: {
    icon: LucideIcon;
    title: string;
    description: string;
  }) => ReactNode;
  /** A settings row with an action button (Data → Sync, Purge, …). */
  ActionRow: (p: {
    title: string;
    description: string;
    action: string;
    onClick: () => void;
    disabled?: boolean;
  }) => ReactNode;
  toast: {
    success: (
      message: string,
      opts?: { action?: { label: string; onClick: () => void } },
    ) => void;
    error: (message: string) => void;
  };
}

// ---------------------------------------------------------------------------
// shadcn (the app)
// ---------------------------------------------------------------------------

const BUTTON_VARIANT = {
  primary: "default",
  secondary: "outline",
  ghost: "ghost",
  danger: "ghost",
} as const;

export const shadcnSettingsUi: SettingsUi = {
  Nav: ({ items, current, onSelect }) => (
    <nav
      aria-label="Settings sections"
      className="flex gap-1 overflow-x-auto md:flex-col"
    >
      {items.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onSelect(s.id)}
          aria-current={current === s.id ? "page" : undefined}
          className={cn(
            "flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm whitespace-nowrap",
            current === s.id
              ? "bg-muted font-medium"
              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
        >
          <s.icon className="size-4" />
          {s.label}
        </button>
      ))}
    </nav>
  ),
  Layout: ({ nav, children }) => (
    <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
      {nav}
      <div className="min-w-0">{children}</div>
    </div>
  ),
  Section: ({ title, description, actions, footer, flush, children }) => (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {actions ? (
          <CardAction className="flex gap-2">{actions}</CardAction>
        ) : null}
      </CardHeader>
      {children ? (
        <CardContent className={flush ? "p-0" : "space-y-5"}>
          {children}
        </CardContent>
      ) : null}
      {footer ? (
        <CardFooter className="text-muted-foreground flex-col items-start gap-2 text-xs">
          {footer}
        </CardFooter>
      ) : null}
    </Card>
  ),
  Stack: ({ children }) => <div className="space-y-6">{children}</div>,
  Grid: ({ columns = 2, children }) => (
    <div className={cn("grid gap-4", columns === 2 && "sm:grid-cols-2")}>
      {children}
    </div>
  ),
  Note: ({ children }) => (
    <p className="text-muted-foreground text-sm">{children}</p>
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
    <div className={cn("space-y-1.5", wide && "sm:col-span-2")}>
      {label ? <Label htmlFor={id}>{label}</Label> : null}
      <div className={cn("flex gap-2", narrow && "max-w-xs")}>
        <Input
          id={id}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          onKeyDown={(e) => {
            if (onSave && e.key === "Enter") {
              e.preventDefault();
              onSave();
            }
          }}
        />
        {onSave ? (
          <UiButton variant="outline" onClick={onSave}>
            Save
          </UiButton>
        ) : null}
      </div>
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  ),
  TextareaField: ({ id, label, value, onChange, rows, wide }) => (
    <div className={cn("space-y-1.5", wide && "sm:col-span-2")}>
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  ),
  SelectField: ({
    id,
    label,
    ariaLabel,
    value,
    onChange,
    options,
    placeholder,
    disabled,
    compact,
    width,
    wide,
  }) => {
    const select = (
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger
          id={id}
          size={compact ? "sm" : "default"}
          className={compact ? width : "w-full"}
          aria-label={ariaLabel}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.icon ? (
                <span className="inline-flex items-center gap-2 capitalize">
                  {o.icon}
                  {o.label}
                </span>
              ) : (
                o.label
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
    if (!label) return select;
    return (
      <div className={cn("space-y-1.5", wide && "sm:col-span-2")}>
        <Label htmlFor={id}>{label}</Label>
        {select}
      </div>
    );
  },
  ToggleField: ({ id, label, description, checked, onChange, disabled }) => (
    <label htmlFor={id} className="flex items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="text-muted-foreground block text-xs">
          {description}
        </span>
      </span>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
      />
    </label>
  ),
  CheckboxField: ({ id, label, checked, onChange }) => (
    <label htmlFor={id} className="flex items-center gap-2 text-sm">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
      />
      {label}
    </label>
  ),
  Button: ({
    variant = "primary",
    size = "md",
    icon,
    iconOnly,
    ariaLabel,
    onClick,
    disabled,
    children,
  }) => (
    <UiButton
      variant={BUTTON_VARIANT[variant]}
      size={iconOnly ? "icon" : size === "sm" ? "sm" : "default"}
      className={cn(
        iconOnly && "size-7",
        variant === "danger" && "text-destructive",
      )}
      aria-label={ariaLabel}
      onClick={onClick}
      disabled={disabled}
    >
      {icon}
      {children}
    </UiButton>
  ),
  Badge: ({ children }) => <UiBadge variant="outline">{children}</UiBadge>,
  Table: ({ children }) => <UiTable>{children}</UiTable>,
  THead: ({ children }) => <TableHeader>{children}</TableHeader>,
  TBody: ({ children }) => <TableBody>{children}</TableBody>,
  Tr: ({ className, muted, children }) => (
    <TableRow className={cn(muted && "text-muted-foreground", className)}>
      {children}
    </TableRow>
  ),
  Th: ({ className, children, colSpan }) => (
    <TableHead
      className={cn("first:pl-4 last:pr-4", className)}
      colSpan={colSpan}
    >
      {children}
    </TableHead>
  ),
  Td: ({ className, children, colSpan }) => (
    <TableCell
      className={cn("first:pl-4 last:pr-4", className)}
      colSpan={colSpan}
    >
      {children}
    </TableCell>
  ),
  Dialog: ({ title, description, onClose, footer, wide, children }) => (
    <UiDialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={wide ? "sm:max-w-lg" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        {children}
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </UiDialog>
  ),
  Skeleton: ({ height }) => (
    <UiSkeleton className="rounded-xl" style={{ height }} />
  ),
  Progress: ({ value }) => <UiProgress value={value} />,
  Empty: ({ icon, title, description }) => (
    <EmptyState icon={icon} title={title} description={description} />
  ),
  ActionRow: ({ title, description, action, onClick, disabled }) => (
    <Card variant="framed" size="sm">
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium">{title}</div>
          <div className="text-muted-foreground text-xs">{description}</div>
        </div>
        <UiButton
          variant="outline"
          size="sm"
          onClick={onClick}
          disabled={disabled}
        >
          {action}
        </UiButton>
      </CardContent>
    </Card>
  ),
  toast: {
    success: (message, opts) => {
      uiToast.success(message, opts);
    },
    error: (message) => {
      uiToast.error(message);
    },
  },
};

const SettingsUiContext = createContext<SettingsUi>(shadcnSettingsUi);

export const SettingsUiProvider = SettingsUiContext.Provider;

export function useSettingsUi(): SettingsUi {
  return useContext(SettingsUiContext);
}
