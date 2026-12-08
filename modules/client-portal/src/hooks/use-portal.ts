"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createContext, createElement, useContext, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession, useSupabase } from "@acme/api";

import type { Database, Json } from "../db/database.types";
import type {
  CaseFilter,
  CaseList,
  Message,
  PortalCaseDetail,
  PortalForm,
  PortalMe,
  PortalPartner,
  PortalSettings,
  Quote,
  QuoteLine,
  StatusView,
  TaskFilter,
  TaskList,
  TaskScope,
  ThreadSummary,
} from "../types";
import { CLIENT_VIEW_HEADER, withClientView } from "../view";

export type PortalDb = SupabaseClient<Database>;

/** The Supabase client, typed with the portal's own tables and functions. */
export function usePortalDb(): PortalDb {
  // Needed in hosts whose generated types don't include the portal's tables
  // yet (unnecessary once `pnpm db:gen-types` has run with it installed).
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  const db = useSupabase() as unknown as PortalDb;
  const view = useContext(ClientView);
  return useMemo(() => (view ? withClientView(db, view) : db), [db, view]);
}

// ---------------------------------------------------------------------------
// Client view (view.ts): the client pages wrap their content in
// <PortalClientViewProvider>, so staff see them as clients do. Their queries
// get their own cache entries (the staff pages share the same hooks).
// ---------------------------------------------------------------------------

const ClientView = createContext<string | null>(null);

export function PortalClientViewProvider({
  view,
  children,
}: {
  view: string | null;
  children: React.ReactNode;
}) {
  return createElement(ClientView.Provider, { value: view }, children);
}

/** The client view these hooks run in, or null (staff pages, native). */
export function usePortalClientView(): string | null {
  return useContext(ClientView);
}

function useViewKey() {
  const view = useContext(ClientView);
  return (key: readonly unknown[]): readonly unknown[] =>
    view ? [...key, { view }] : key;
}

export const portalKeys = {
  all: ["client-portal"] as const,
  me: ["client-portal", "me"] as const,
  cases: (filter: CaseFilter, q: string) =>
    ["client-portal", "cases", filter, q] as const,
  case: (id: string) => ["client-portal", "case", id] as const,
  tasks: ["client-portal", "tasks"] as const,
  taskList: (scope: TaskScope, filter: TaskFilter, q: string) =>
    ["client-portal", "tasks", scope, filter, q] as const,
  threads: (status: string | null) =>
    ["client-portal", "threads", status] as const,
  thread: (id: string) => ["client-portal", "thread", id] as const,
  messages: (id: string) => ["client-portal", "messages", id] as const,
  quotes: ["client-portal", "quotes"] as const,
  quote: (id: string) => ["client-portal", "quote", id] as const,
  forms: ["client-portal", "forms"] as const,
  form: (id: string) => ["client-portal", "form", id] as const,
  settings: ["client-portal", "settings"] as const,
};

export function messageOf(err: unknown): string {
  if (err && typeof err === "object" && "message" in err)
    return String(err.message);
  return "Something went wrong";
}

/** "" (an unset form field) → undefined, so the function's default applies. */
function blankToUndefined(v: string | undefined): string | undefined {
  return v?.trim() ? v : undefined;
}

async function unwrap<T>(
  p: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw error instanceof Error ? error : new Error(messageOf(error));
  return data as T;
}

// ---------------------------------------------------------------------------
// Module API (server routes at /api/mod/client-portal/*). Web calls the same
// origin; native passes its API origin through <PortalApiProvider>.
// ---------------------------------------------------------------------------

const ApiBase = createContext("");

export function PortalApiProvider({
  baseUrl,
  children,
}: {
  baseUrl: string;
  children: React.ReactNode;
}) {
  return createElement(ApiBase.Provider, { value: baseUrl }, children);
}

export function usePortalApi() {
  const supabase = useSupabase();
  const base = useContext(ApiBase);
  const view = useContext(ClientView);
  return async function call<T>(
    path: string,
    init: RequestInit & { json?: unknown } = {},
  ): Promise<T> {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw new Error("Not signed in");
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${session.access_token}`);
    if (view) headers.set(CLIENT_VIEW_HEADER, view);
    let body = init.body;
    if (init.json !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(init.json);
    }
    const res = await fetch(`${base}/api/mod/client-portal${path}`, {
      ...init,
      headers,
      body,
    });
    const data = (await res.json().catch(() => null)) as
      (T & { error?: string }) | null;
    if (!res.ok)
      throw new Error(data?.error ?? `Request failed (${res.status})`);
    return data as T;
  };
}

// ---------------------------------------------------------------------------
// Who am I
// ---------------------------------------------------------------------------

export function usePortalMe() {
  const vk = useViewKey();
  const db = usePortalDb();
  const { user } = useSession();
  return useQuery({
    queryKey: vk(portalKeys.me),
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<PortalMe> => {
      const me = await unwrap<PortalMe>(db.rpc("mod_client_portal_me"));
      // Partner users (0.6.0) work the team side for their assigned
      // accounts: the database scopes every row; the page shows team views
      // without the staff-only parts.
      const partner = await unwrap<PortalPartner | null>(
        (
          db as unknown as {
            rpc(fn: string): PromiseLike<{ data: unknown; error: unknown }>;
          }
        ).rpc("mod_client_portal_partner"),
      ).catch(() => null);
      if (partner?.is_partner) {
        return { ...me, is_staff: true, partner };
      }
      return partner?.preview ? { ...me, partner } : me;
    },
  });
}

/** The client label/tone for a CRM status (falls back to the raw value). */
export function statusView(
  me: PortalMe | undefined,
  value: string,
): StatusView {
  return (
    me?.statuses.find((s) => s.value === value) ?? {
      value,
      label: value,
      tone: "neutral",
      waiting: false,
      closed: false,
    }
  );
}

// ---------------------------------------------------------------------------
// Tickets (CRM cases)
// ---------------------------------------------------------------------------

export function useCases(filter: CaseFilter = "open", q = "", limit = 50) {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk([...portalKeys.cases(filter, q), limit]),
    queryFn: () =>
      unwrap<CaseList>(
        db.rpc("mod_client_portal_cases", {
          _filter: filter,
          _q: q || undefined,
          _limit: limit,
        }),
      ),
  });
}

// ---------------------------------------------------------------------------
// Tasks (CRM tasks shared with the client, crm 1.5; 016)
// ---------------------------------------------------------------------------

/** My Tasks (`mine`: assigned to the client) or All Tasks (`all`). */
export function useTasks(
  scope: TaskScope,
  filter: TaskFilter = "open",
  q = "",
  limit = 100,
) {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk([...portalKeys.taskList(scope, filter, q), limit]),
    queryFn: () =>
      unwrap<TaskList>(
        db.rpc("mod_client_portal_tasks", {
          _scope: scope,
          _filter: filter,
          _q: q || undefined,
          _limit: limit,
        }),
      ),
  });
}

/** Mark a task assigned to the client done (or reopen it). */
export function useCompleteTask() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; done: boolean }) =>
      unwrap<{ id: string; is_closed: boolean; status: string }>(
        db.rpc("mod_client_portal_complete_task", {
          _id: input.id,
          _done: input.done,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.tasks }),
  });
}

export function useCase(id: string) {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk(portalKeys.case(id)),
    enabled: !!id,
    // Replies arrive from staff while the client is reading.
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    queryFn: () =>
      unwrap<PortalCaseDetail>(db.rpc("mod_client_portal_case", { _id: id })),
  });
}

export function useCreateCase() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      subject: string;
      description?: string;
      type?: string;
      priority?: string;
      labels?: string[];
    }) =>
      unwrap<{ id: string; case_number: string }>(
        db.rpc("mod_client_portal_create_case", {
          _subject: input.subject,
          _description: blankToUndefined(input.description),
          _type: blankToUndefined(input.type),
          _priority: blankToUndefined(input.priority),
          _labels: input.labels ?? [],
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useAddCaseComment(caseId: string) {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      unwrap<{ id: string }>(
        db.rpc("mod_client_portal_add_case_comment", {
          _case: caseId,
          _body: body,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useSetCaseOpen(caseId: string) {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (open: boolean) =>
      unwrap<StatusView>(
        db.rpc("mod_client_portal_set_case_open", {
          _case: caseId,
          _open: open,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

/** Staff (014): a reply the client sees, or an internal note. */
export function useStaffReply(caseId: string) {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; internal: boolean }) =>
      unwrap<{ id: string }>(
        db.rpc("mod_client_portal_staff_reply", {
          _case: caseId,
          _body: input.body,
          _internal: input.internal,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

/** Staff (014): close or reopen a ticket. */
export function useStaffSetCaseOpen(caseId: string) {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (open: boolean) =>
      unwrap<StatusView>(
        db.rpc("mod_client_portal_staff_set_case_open", {
          _case: caseId,
          _open: open,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export function useThreads(status: "open" | "closed" | null = null) {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk(portalKeys.threads(status)),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    queryFn: () =>
      unwrap<ThreadSummary[]>(
        db.rpc("mod_client_portal_threads_with_unread", {
          _status: status ?? undefined,
        }),
      ),
  });
}

export function useThread(id: string) {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk(portalKeys.thread(id)),
    enabled: !!id,
    queryFn: () =>
      unwrap<{
        id: string;
        subject: string;
        status: "open" | "closed";
        contact_id: string;
        account_id: string | null;
        assigned_to: string | null;
        case_id: string | null;
        created_at: string;
      }>(
        db
          .from("mod_client_portal_threads")
          .select(
            "id, subject, status, contact_id, account_id, assigned_to, case_id, created_at",
          )
          .eq("id", id)
          .single(),
      ),
  });
}

export function useMessages(threadId: string) {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk(portalKeys.messages(threadId)),
    enabled: !!threadId,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    queryFn: () =>
      unwrap<Message[]>(
        db
          .from("mod_client_portal_messages")
          .select(
            "id, thread_id, author_id, author_kind, body, channel, is_internal, created_at",
          )
          .eq("thread_id", threadId)
          .is("deleted_at", null)
          .order("created_at", { ascending: true }),
      ),
  });
}

export function useCreateThread() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      scopeId?: string;
      contactId: string;
      accountId?: string | null;
      subject: string;
      body: string;
    }) => {
      const thread = await unwrap<{ id: string }>(
        db
          .from("mod_client_portal_threads")
          .insert({
            // The thread stamp fills scope_id from the contact.
            scope_id: input.scopeId ?? "00000000-0000-0000-0000-000000000000",
            contact_id: input.contactId,
            account_id: input.accountId ?? null,
            subject: input.subject,
          })
          .select("id")
          .single(),
      );
      await unwrap(
        db
          .from("mod_client_portal_messages")
          .insert({ thread_id: thread.id, body: input.body }),
      );
      return thread;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useSendMessage(threadId: string) {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; internal?: boolean }) =>
      unwrap(
        db.from("mod_client_portal_messages").insert({
          thread_id: threadId,
          body: input.body,
          is_internal: input.internal ?? false,
        }),
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: portalKeys.messages(threadId) });
      void qc.invalidateQueries({ queryKey: ["client-portal", "threads"] });
    },
  });
}

export function useMarkThreadRead(threadId: string) {
  const db = usePortalDb();
  const qc = useQueryClient();
  const { user } = useSession();
  return useMutation({
    mutationFn: async () => {
      if (!user) return;
      await unwrap(
        db.from("mod_client_portal_reads").upsert(
          {
            thread_id: threadId,
            user_id: user.id,
            last_read_at: new Date().toISOString(),
          },
          { onConflict: "thread_id,user_id" },
        ),
      );
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["client-portal", "threads"] }),
  });
}

// ---------------------------------------------------------------------------
// Quotes
// ---------------------------------------------------------------------------

export function useQuotes() {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk(portalKeys.quotes),
    queryFn: () =>
      unwrap<Quote[]>(
        db
          .from("mod_client_portal_quotes")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
  });
}

export function useQuote(id: string) {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk(portalKeys.quote(id)),
    enabled: !!id,
    queryFn: async () => {
      const quote = await unwrap<Quote>(
        db.from("mod_client_portal_quotes").select("*").eq("id", id).single(),
      );
      const lines = await unwrap<QuoteLine[]>(
        db
          .from("mod_client_portal_quote_lines")
          .select("*")
          .eq("quote_id", id)
          .order("position"),
      );
      return { quote, lines };
    },
  });
}

export function useRespondQuote(id: string) {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { accept: boolean; name?: string; reason?: string }) =>
      unwrap<Quote>(
        db.rpc("mod_client_portal_respond_quote", {
          _quote: id,
          _accept: input.accept,
          _name: input.name,
          _reason: input.reason,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

// ---------------------------------------------------------------------------
// Forms (served by the module's server routes: Payload form-builder forms)
// ---------------------------------------------------------------------------

export function usePortalForms() {
  const vk = useViewKey();
  const call = usePortalApi();
  return useQuery({
    queryKey: vk(portalKeys.forms),
    queryFn: () => call<{ forms: PortalForm[] }>("/forms"),
  });
}

export function usePortalForm(id: string) {
  const vk = useViewKey();
  const call = usePortalApi();
  return useQuery({
    queryKey: vk(portalKeys.form(id)),
    enabled: !!id,
    queryFn: () =>
      call<{ form: PortalForm }>(`/forms/one?id=${encodeURIComponent(id)}`),
  });
}

/**
 * Clients (015): ask for a quote. It opens an opportunity in the CRM that
 * staff draft the quote from.
 */
export function useRequestQuote() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      summary: string;
      details: string;
      budget?: string;
      timeline?: string;
    }) =>
      unwrap<{ kind: "opportunity"; id: string }>(
        db.rpc("mod_client_portal_request_quote", {
          _summary: input.summary,
          _details: input.details,
          _budget: input.budget,
          _timeline: input.timeline,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useSubmitForm(id: string) {
  const call = usePortalApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      call<{ kind: string; id?: string; case_number?: string }>(
        "/forms/submit",
        { method: "POST", json: { formId: id, values } },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

// ---------------------------------------------------------------------------
// Attachments (server routes; bytes in a private storage bucket)
// ---------------------------------------------------------------------------

export function useUploadAttachment() {
  const call = usePortalApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      ownerType: "case" | "case_comment" | "thread" | "message" | "quote";
      ownerId: string;
      file: Blob & { name?: string };
    }) => {
      const form = new FormData();
      form.append("ownerType", input.ownerType);
      form.append("ownerId", input.ownerId);
      // React Native's FormData type takes two arguments; the web's also
      // takes a file name.
      (
        form as unknown as {
          append(name: string, value: Blob, fileName?: string): void;
        }
      ).append("file", input.file, input.file.name ?? "upload");
      return call<{ id: string }>("/files/upload", {
        method: "POST",
        body: form,
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useAttachmentUrl() {
  const call = usePortalApi();
  return (id: string) =>
    call<{ url: string }>(`/files/url?id=${encodeURIComponent(id)}`);
}

// ---------------------------------------------------------------------------
// Staff: settings, access, inbox, quotes
// ---------------------------------------------------------------------------

export function usePortalSettings() {
  const vk = useViewKey();
  const db = usePortalDb();
  return useQuery({
    queryKey: vk(portalKeys.settings),
    queryFn: () =>
      unwrap<PortalSettings>(
        db.from("mod_client_portal_site").select("*").eq("id", true).single(),
      ),
  });
}

export function useSavePortalSettings() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<PortalSettings>) =>
      unwrap<PortalSettings>(
        db.rpc("mod_client_portal_save_settings", {
          _patch: patch as unknown as Json,
        }),
      ),
    onSuccess: (row) => {
      qc.setQueryData(portalKeys.settings, row);
      void qc.invalidateQueries({ queryKey: portalKeys.me });
    },
  });
}

export function useThreadToCase() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) =>
      unwrap<{ id: string; case_number: string }>(
        db.rpc("mod_client_portal_thread_to_case", { _thread: threadId }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useUpdateThread() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      status?: "open" | "closed";
      assigned_to?: string | null;
    }) => {
      const { id, ...values } = input;
      return unwrap(
        db.from("mod_client_portal_threads").update(values).eq("id", id),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useSaveQuote() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id?: string;
      values: Partial<Quote>;
      lines?: { description: string; quantity: number; unit_price: number }[];
    }) => {
      const { id: _id, number: _n, status: _s, ...values } = input.values;
      const quote = input.id
        ? await unwrap<{ id: string }>(
            db
              .from("mod_client_portal_quotes")
              .update(values)
              .eq("id", input.id)
              .select("id")
              .single(),
          )
        : await unwrap<{ id: string }>(
            db
              .from("mod_client_portal_quotes")
              .insert({
                ...values,
                scope_id: "00000000-0000-0000-0000-000000000000",
                contact_id: values.contact_id ?? "",
                title: values.title ?? "Quote",
              })
              .select("id")
              .single(),
          );
      if (input.lines) {
        await unwrap(
          db
            .from("mod_client_portal_quote_lines")
            .delete()
            .eq("quote_id", quote.id),
        );
        if (input.lines.length)
          await unwrap(
            db.from("mod_client_portal_quote_lines").insert(
              input.lines.map((l, i) => ({
                quote_id: quote.id,
                position: i,
                description: l.description,
                quantity: l.quantity,
                unit_price: l.unit_price,
              })),
            ),
          );
      }
      return quote;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

export function useSendQuote() {
  const db = usePortalDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      unwrap<Quote>(db.rpc("mod_client_portal_send_quote", { _quote: id })),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}
