import { describe, expect, it } from "vitest";

import {
  answersMarker,
  buildFinishPrompt,
  buildShortFinishPrompt,
  finishLink,
  parseAnswers,
  parseQuestions,
  questionsMarker,
  SHORT_PROMPT_MAX,
} from "./update-finish";

const input = {
  repo: "acme/app",
  pr: 80,
  title: "Update Dream Starter Kit 2.15.0 → 2.16.0",
  branch: "dream/kit-update-2026-12-05",
  conflicts: [".dream-update/conflicts/.env.example.patch"],
  failedChecks: [{ name: "typecheck", log: "TS2322: nope" }],
};

describe("finish prompts", () => {
  it("names the PR, the records and the failing checks, with logs", () => {
    const p = buildFinishPrompt(input);
    expect(p).toContain("PR #80 in acme/app");
    expect(p).toContain(".env.example.patch");
    expect(p).toContain("Failing checks: typecheck.");
    expect(p).toContain("TS2322: nope");
    expect(p).toContain(".dream-update/questions.json");
  });

  it("keeps the short prompt within a deep link's budget, without logs", () => {
    const p = buildShortFinishPrompt({
      ...input,
      conflicts: Array.from({ length: 400 }, (_, i) => `f${i}.patch`),
    });
    expect(p.length).toBeLessThanOrEqual(SHORT_PROMPT_MAX);
    expect(buildShortFinishPrompt(input)).not.toContain("TS2322");
    expect(buildShortFinishPrompt(input)).toContain("gh pr checkout 80");
  });

  it("passes the owner's answers on", () => {
    const p = buildFinishPrompt({
      ...input,
      answers: [{ question: "Keep release.yml deleted?", answer: "Yes" }],
    });
    expect(p).toContain("Keep release.yml deleted? → Yes");
  });
});

describe("finishLink", () => {
  it("encodes the prompt into each agent's link", () => {
    const prompt = "fix it & push\nnow";
    expect(finishLink("claude-code", { repo: "acme/app", pr: 1, prompt })).toBe(
      "claude-cli://open?repo=acme%2Fapp&q=fix%20it%20%26%20push%0Anow",
    );
    expect(finishLink("cursor", { repo: "acme/app", pr: 1, prompt })).toBe(
      "cursor://anysphere.cursor-deeplink/prompt?text=fix%20it%20%26%20push%0Anow",
    );
    expect(finishLink("codex", { repo: "acme/app", pr: 1, prompt })).toMatch(
      /^codex:\/\/new\?originUrl=https%3A%2F%2Fgithub\.com%2Facme%2Fapp\.git&prompt=fix/,
    );
    expect(finishLink("copilot", { repo: "acme/app", pr: 7, prompt })).toBe(
      "https://github.com/acme/app/pull/7#issuecomment-new",
    );
  });
});

describe("question markers", () => {
  it("round-trips questions and answers, even with --> in the text", () => {
    const q = {
      id: "q1",
      questions: [
        {
          question: "Keep your merged policy --> or crm's?",
          header: "Policy",
          multiSelect: false,
          options: [
            { label: "Keep mine (Recommended)" },
            { label: "Take crm's" },
          ],
        },
      ],
    };
    const body = `text\n${questionsMarker(q)}\nmore`;
    expect(parseQuestions(body)).toEqual(q);
    const a = { id: "q1", answers: [{ question: "x", answer: "Keep mine" }] };
    expect(parseAnswers(answersMarker(a))).toEqual(a);
  });

  it("ignores malformed questions", () => {
    expect(parseQuestions("<!-- dream-questions {nope} -->")).toBeNull();
    expect(
      parseQuestions(
        questionsMarker({
          id: "x",
          questions: [
            {
              question: "one option",
              header: "h",
              multiSelect: false,
              options: [{ label: "a" }],
            },
          ],
        }),
      ),
    ).toBeNull();
  });
});
