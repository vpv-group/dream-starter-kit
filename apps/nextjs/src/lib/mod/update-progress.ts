import "server-only";

import type { FinishInput, UpdateQuestions } from "@acme/mod-kit";
import { buildShortFinishPrompt, parseQuestions } from "@acme/mod-kit";

import type { CheckProgress, OpsPr, StageInfo } from "./ops-core";
import { githubApi } from "./admin-ops";
import { prStage, summarizeChecks } from "./ops-core";

/**
 * Where each open update PR stands, for the Updates widget and the bar above
 * /admin: its check progress, its stage in plain words, Claude's questions,
 * and (when it needs someone) the prompt Finish update hands an agent.
 * A few GitHub reads per open update PR; fails soft to "starting checks".
 */

export interface PrProgress {
  number: number;
  url: string;
  title: string;
  kind: OpsPr["kind"];
  slug: string | null;
  checks: CheckProgress | null;
  status: StageInfo;
  /** The first failing check's page, for "Show details". */
  failedUrl: string | null;
  questions: UpdateQuestions | null;
  /** The deep-link prompt (stage attention or question). */
  prompt: string | null;
}

async function json<T>(path: string): Promise<T | null> {
  try {
    const res = await githubApi(path);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Is the AI_GATEWAY_API_KEY Actions secret there? Unknown without access. */
export async function aiKeyStatus(): Promise<
  "present" | "missing" | "unknown"
> {
  try {
    const res = await githubApi("/actions/secrets/AI_GATEWAY_API_KEY");
    if (res.ok) return "present";
    return res.status === 404 ? "missing" : "unknown";
  } catch {
    return "unknown";
  }
}

/** The owner's choice, or on when the key is (or may be) there. */
export function autoFinishOn(
  setting: boolean | null,
  key: "present" | "missing" | "unknown",
): boolean {
  return setting ?? key !== "missing";
}

export async function prProgress(
  prs: OpsPr[],
  repo: string | null,
  opts: { autoMerge: boolean; autoFinish: boolean },
): Promise<PrProgress[]> {
  return Promise.all(
    prs.map(async (pr) => {
      const runs = pr.sha
        ? await json<{
            check_runs?: {
              name: string;
              status: string;
              conclusion: string | null;
              html_url?: string | null;
            }[];
          }>(`/commits/${pr.sha}/check-runs?per_page=100`)
        : null;
      const checks = runs?.check_runs ? summarizeChecks(runs.check_runs) : null;
      const status = prStage(pr, checks, opts);

      let questions: UpdateQuestions | null = null;
      if (pr.needsAnswer) {
        const comments = await json<{ body: string | null }[]>(
          `/issues/${pr.number}/comments?per_page=100`,
        ).then((c) => c ?? []);
        for (const c of comments.reverse()) {
          questions = parseQuestions(c.body);
          if (questions) break;
        }
      }

      let prompt: string | null = null;
      if (status.stage === "attention" || status.stage === "question") {
        const files =
          (await json<{ filename: string }[]>(
            `/pulls/${pr.number}/files?per_page=100`,
          )) ?? [];
        const input: FinishInput = {
          repo: repo ?? "",
          pr: pr.number,
          title: pr.title,
          branch: "",
          conflicts: files
            .map((f) => f.filename)
            .filter((f) => f.startsWith(".dream-update/conflicts/")),
          failedChecks:
            checks?.failedName && checks.failed > 0
              ? [{ name: checks.failedName }]
              : [],
        };
        prompt = buildShortFinishPrompt(input);
      }

      return {
        number: pr.number,
        url: pr.url,
        title: pr.title,
        kind: pr.kind,
        slug: pr.slug,
        checks,
        status,
        failedUrl: checks?.failedUrl ?? null,
        questions,
        prompt,
      };
    }),
  );
}
