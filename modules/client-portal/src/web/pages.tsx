"use client";

import type * as React from "react";
import { Suspense } from "react";
import { useParams } from "next/navigation";

import { Skeleton } from "@acme/ui/skeleton";

import { PortalShell } from "./components/shell";
import { PortalAccess } from "./staff/access";
import { PortalInbox } from "./staff/inbox";
import { StaffOpportunityProject } from "./staff/project";
import { StaffQuoteEditor, StaffQuotes } from "./staff/quotes";
import { StaffShell } from "./staff/staff-shell";
import { StaffClientWorkspace } from "./staff/workspace";
import { PortalForms, PortalFormView } from "./views/forms";
import { PortalHome } from "./views/home";
import { PortalMessages } from "./views/messages";
import { PortalQuoteRequest } from "./views/quote-request";
import { PortalQuote, PortalQuotes } from "./views/quotes";
import { PortalTasks } from "./views/tasks";
import { PortalTicket } from "./views/ticket";
import { PortalTickets } from "./views/tickets";

// useSearchParams needs a Suspense boundary in the App Router.
function Boundary({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      {children}
    </Suspense>
  );
}

function useId(name: string): string {
  const params = useParams<Record<string, string>>();
  return params[name] ?? "";
}

/** /a/portal */
export function ClientPortalPage() {
  const page = <PortalHome />;
  return <PortalShell staff={page}>{page}</PortalShell>;
}

// Staff with "All workspaces" work these pages as staff (`staff`): every
// client's tickets and conversations with internal notes, the quotes with
// drafts, and the overview as a staff dashboard. With one workspace picked
// they see the client's view, read-only.

/** /a/tickets */
export function PortalTicketsPage() {
  const page = (
    <Boundary>
      <PortalTickets />
    </Boundary>
  );
  return <PortalShell staff={page}>{page}</PortalShell>;
}

/** /a/tickets/[id] */
export function PortalTicketPage() {
  const id = useId("id");
  const page = <PortalTicket key={id} id={id} />;
  return <PortalShell staff={page}>{page}</PortalShell>;
}

/** /a/tasks — tasks assigned to the client (crm 1.5, 016). */
export function PortalMyTasksPage() {
  const page = (
    <Boundary>
      <PortalTasks key="mine" scope="mine" />
    </Boundary>
  );
  return <PortalShell staff={page}>{page}</PortalShell>;
}

/** /a/tasks/all — every task shared with the client. */
export function PortalAllTasksPage() {
  const page = (
    <Boundary>
      <PortalTasks key="all" scope="all" />
    </Boundary>
  );
  return <PortalShell staff={page}>{page}</PortalShell>;
}

/** /a/messages */
export function PortalMessagesPage() {
  return (
    <PortalShell staff={<PortalInbox selectedId={null} />}>
      <Boundary>
        <PortalMessages selectedId={null} />
      </Boundary>
    </PortalShell>
  );
}

/** /a/messages/[id] */
export function PortalThreadPage() {
  const id = useId("id");
  return (
    <PortalShell staff={<PortalInbox selectedId={id} />}>
      <Boundary>
        <PortalMessages selectedId={id} />
      </Boundary>
    </PortalShell>
  );
}

/** /a/forms */
export function PortalFormsPage() {
  const page = <PortalForms />;
  return <PortalShell staff={page}>{page}</PortalShell>;
}

/** /a/forms/[id] */
export function PortalFormPage() {
  const id = useId("id");
  const page = <PortalFormView key={id} id={id} />;
  return <PortalShell staff={page}>{page}</PortalShell>;
}

/** /a/quotes */
export function PortalQuotesPage() {
  return (
    <PortalShell staff={<StaffQuotes />}>
      <PortalQuotes />
    </PortalShell>
  );
}

/** /a/quotes/request: clients ask for a quote (a CRM opportunity). */
export function PortalQuoteRequestPage() {
  const page = <PortalQuoteRequest />;
  return <PortalShell staff={page}>{page}</PortalShell>;
}

/** /a/quotes/[id] ("new" creates one, for staff) */
export function PortalQuotePage() {
  const id = useId("id");
  return (
    <PortalShell
      staff={
        <Boundary>
          <StaffQuoteEditor key={id} id={id} />
        </Boundary>
      }
    >
      <PortalQuote key={id} id={id} />
    </PortalShell>
  );
}

/** /a/portal/access */
export function PortalAccessPage() {
  return (
    <StaffShell>
      <Boundary>
        <PortalAccess />
      </Boundary>
    </StaffShell>
  );
}

/** /a/portal/quotes */
export function PortalStaffQuotesPage() {
  return (
    <StaffShell>
      <StaffQuotes />
    </StaffShell>
  );
}

/** /a/portal/quotes/[id] ("new" creates one) */
export function PortalStaffQuotePage() {
  const id = useId("id");
  return (
    <StaffShell>
      <Boundary>
        <StaffQuoteEditor key={id} id={id} />
      </Boundary>
    </StaffShell>
  );
}

/** /a/portal/workspace?account= — a client's workspace. */
export function PortalStaffWorkspacePage() {
  return (
    <StaffShell>
      <Boundary>
        <StaffClientWorkspace />
      </Boundary>
    </StaffShell>
  );
}

/** /a/portal/project?opportunity= — the project for a deal. */
export function PortalStaffProjectPage() {
  return (
    <StaffShell>
      <Boundary>
        <StaffOpportunityProject />
      </Boundary>
    </StaffShell>
  );
}
