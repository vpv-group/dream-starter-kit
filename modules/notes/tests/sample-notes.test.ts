import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { SAMPLE_FOLDER_NAMES, SAMPLE_NOTE_TITLES } from "../src/sample-notes";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Allowlisted fictional demo titles — the only sample titles this module may ship. */
const EXPECTED_TITLES = [
  "Welcome to Notes",
  "Product principles",
  "Sprint planning template",
  "Launch checklist",
  "Design review: onboarding",
  "Research: competitor walkthrough",
  "Team sync agenda",
  "Bug triage notes",
  "Content calendar draft",
  "Incident retrospect outline",
] as const;

const EXPECTED_FOLDERS = ["Getting started", "Playbooks"] as const;

describe("sample notes", () => {
  it("ships only the allowlisted fictional demo titles", () => {
    expect([...SAMPLE_NOTE_TITLES]).toEqual([...EXPECTED_TITLES]);
    expect([...SAMPLE_FOLDER_NAMES]).toEqual([...EXPECTED_FOLDERS]);
  });

  it("keeps migration 006 aligned with the sample title list", () => {
    const sql = readFileSync(
      path.join(root, "supabase/migrations/006_sample_notes.sql"),
      "utf8",
    );
    for (const title of SAMPLE_NOTE_TITLES) {
      expect(sql).toContain(`'${title}'`);
    }
    for (const name of SAMPLE_FOLDER_NAMES) {
      expect(sql).toContain(`'${name}'`);
    }
  });
});
