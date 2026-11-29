import type { Field } from "payload";

/**
 * Forms (the form-builder plugin) in tabs (PLAN §11.15): Fields ·
 * Confirmation · Emails · Submissions. The plugin's own fields are sorted
 * into the first three by name; anything new it adds lands in Fields. All
 * tabs are unnamed, so no column moves.
 */
const CONFIRMATION = ["confirmationType", "confirmationMessage", "redirect"];
const EMAILS = ["emails"];

const named = (field: Field): string | undefined =>
  "name" in field ? field.name : undefined;

export function formTabs(defaultFields: Field[]): Field[] {
  const inTab = (names: string[]) =>
    defaultFields.filter((f) => names.includes(named(f) ?? ""));
  const rest = defaultFields.filter(
    (f) => ![...CONFIRMATION, ...EMAILS].includes(named(f) ?? ""),
  );
  return [
    {
      type: "tabs",
      tabs: [
        { label: "Fields", fields: rest },
        { label: "Confirmation", fields: inTab(CONFIRMATION) },
        { label: "Emails", fields: inTab(EMAILS) },
        {
          label: "Submissions",
          fields: [
            {
              // A form's submissions, on the form (inverse of
              // form-submissions.form).
              name: "submissions",
              type: "join",
              collection: "form-submissions",
              on: "form",
              admin: {
                defaultColumns: ["createdAt"],
                description: "Submissions received for this form.",
              },
            },
          ],
        },
      ],
    },
  ];
}
