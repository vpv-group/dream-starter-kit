/**
 * Finishing an update PR (docs/UPDATING.md → Finishing an update): the
 * prompt an AI coding agent gets, the links that open one with it, and the
 * question/answer markers Claude and the admin exchange on the PR.
 *
 * Pure and shared: module-ops.yml's `finish` job builds its prompt with it
 * (`pnpm mod ops finish-prompt`), and /admin builds the same prompt for
 * Finish update's dropdown.
 */

export interface FinishInput {
  /** owner/repo */
  repo: string;
  pr: number;
  title: string;
  /** The PR's branch, e.g. dream/kit-update-2026-12-05. */
  branch: string;
  /** Files recorded under .dream-update/conflicts/ (record paths). */
  conflicts: string[];
  /** Checks that failed on the PR's head, with a trimmed log excerpt. */
  failedChecks: { name: string; log?: string }[];
  /** The admin's answers to earlier questions, if any. */
  answers?: { question: string; answer: string }[];
}

export const CONFLICTS_DIR = ".dream-update/conflicts";
export const QUESTIONS_FILE = ".dream-update/questions.json";

/** Deep-link prompt budget: Claude Code's `q` takes 5,000 characters. */
export const SHORT_PROMPT_MAX = 4500;

const STEPS = `Steps (docs/UPDATING.md → Finishing an update, and AGENTS.md):
1. For each record in ${CONFLICTS_DIR}/, bring in what is wanted:
   *.patch = the kit release's change to a file the app kept (try \`git apply --3way\`);
   *.release = the release's whole file; *.deleted = the release deletes it;
   *.app.patch = the app's own edit to a module file that now has the release's version.
   Keep both the app's customizations and the release's new behavior.
2. Delete .dream-update/ (except ${QUESTIONS_FILE}, see below).
3. Never hand-edit generated files: regenerate with pnpm install, pnpm mod sync,
   pnpm db:gen-migrations, pnpm db:reset, pnpm db:gen-types, pnpm cms:gen-types,
   pnpm cms:gen-importmap as needed.
4. Reproduce each failing check locally and fix the cause (pnpm typecheck,
   pnpm lint, pnpm format:fix, pnpm test, pnpm test:rls, pnpm test:e2e).
   Fix the app or the test, never delete a test to make it pass.
5. Commit on this branch. Never merge the PR, never squash a kit update.`;

const ASK = `If a choice needs the site owner (keep a customization or take the
release's version, a product decision, anything you'd otherwise guess),
don't guess: write ${QUESTIONS_FILE} as
{"questions":[{"question":"…","header":"≤12 chars","multiSelect":false,
"options":[{"label":"…","description":"…"}]}]} (2-4 options each, put
your recommendation first with "(Recommended)" in its label), finish
everything else, and stop.`;

function facts(input: FinishInput): string {
  const lines = [
    `Finish the Dream update PR #${input.pr} in ${input.repo}: "${input.title}" (branch ${input.branch}).`,
  ];
  if (input.conflicts.length > 0) {
    lines.push(
      `Changes it couldn't merge by itself (${CONFLICTS_DIR}/): ${input.conflicts.join(", ")}.`,
    );
  }
  if (input.failedChecks.length > 0) {
    lines.push(
      `Failing checks: ${input.failedChecks.map((c) => c.name).join(", ")}.`,
    );
  }
  if (input.answers?.length) {
    lines.push(
      "The site owner answered your questions:",
      ...input.answers.map((a) => `- ${a.question} → ${a.answer}`),
      `Apply these answers and delete ${QUESTIONS_FILE}.`,
    );
  }
  return lines.join("\n");
}

/** The full prompt, for the finish job on the runner (already on the branch). */
export function buildFinishPrompt(input: FinishInput): string {
  const logs = input.failedChecks
    .filter((c) => c.log)
    .map((c) => `--- ${c.name} (end of its log) ---\n${c.log}`)
    .join("\n\n");
  return [
    facts(input),
    "You are on the PR's branch in a fresh clone with the local stack available (pnpm dev:setup --profile ci if it isn't up).",
    STEPS,
    ASK,
    logs ? `Failure logs:\n${logs}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * The short prompt, for deep links and the clipboard: the agent fetches
 * the rest itself with gh.
 */
export function buildShortFinishPrompt(input: FinishInput): string {
  const text = [
    facts({
      ...input,
      failedChecks: input.failedChecks.map((c) => ({ name: c.name })),
    }),
    `First: gh pr checkout ${input.pr}. Read failures with gh pr checks ${input.pr} and gh run view <run-id> --log-failed.`,
    STEPS,
    ASK.replace("and stop.", "and ask me instead."),
    "Then push to the PR's branch: checks re-run and the update merges itself when they pass.",
  ].join("\n\n");
  return text.length <= SHORT_PROMPT_MAX
    ? text
    : `${text.slice(0, SHORT_PROMPT_MAX - 1)}…`;
}

export type FinishAgent = "copilot" | "claude-code" | "cursor" | "codex";

/** The order Finish update's dropdown lists them in. */
export const FINISH_AGENTS: {
  id: FinishAgent;
  label: string;
  local: boolean;
}[] = [
  { id: "copilot", label: "Resolve with GitHub Copilot", local: false },
  { id: "claude-code", label: "Resolve with Claude Code", local: true },
  { id: "cursor", label: "Resolve with Cursor", local: true },
  { id: "codex", label: "Resolve with Codex", local: true },
];

/**
 * The link that opens an agent with the prompt filled in (not sent).
 * - Claude Code: claude-cli://open?repo=&q= (code.claude.com/docs/en/deep-links)
 * - Cursor: cursor://anysphere.cursor-deeplink/prompt?text=
 * - Codex: codex://new?originUrl=&prompt=
 * - Copilot: the PR on GitHub. Copilot's agent only takes a request from a
 *   person with write access (a GitHub App token can't assign it), so the
 *   admin pastes the copied prompt into a `@copilot` comment there.
 */
export function finishLink(
  agent: FinishAgent,
  { repo, pr, prompt }: { repo: string; pr: number; prompt: string },
): string {
  const q = encodeURIComponent(prompt);
  switch (agent) {
    case "claude-code":
      return `claude-cli://open?repo=${encodeURIComponent(repo)}&q=${q}`;
    case "cursor":
      return `cursor://anysphere.cursor-deeplink/prompt?text=${q}`;
    case "codex":
      return `codex://new?originUrl=${encodeURIComponent(`https://github.com/${repo}.git`)}&prompt=${q}`;
    case "copilot":
      return `https://github.com/${repo}/pull/${pr}#issuecomment-new`;
  }
}

/** The text an admin pastes as a PR comment for Copilot. */
export function copilotComment(prompt: string): string {
  return `@copilot ${prompt}`;
}

// --- Questions and answers on the PR -------------------------------------

export interface UpdateQuestion {
  question: string;
  header: string;
  multiSelect: boolean;
  options: { label: string; description?: string }[];
}

export interface UpdateQuestions {
  id: string;
  questions: UpdateQuestion[];
}

export interface UpdateAnswers {
  id: string;
  answers: { question: string; answer: string }[];
}

const QUESTIONS_TAG = "<!-- dream-questions ";
const ANSWERS_TAG = "<!-- dream-answers ";
const END = " -->";

/** `-->` can't appear inside the comment marker. */
const safe = (json: string) => json.replaceAll("-->", "--\\u003e");

export function questionsMarker(q: UpdateQuestions): string {
  return `${QUESTIONS_TAG}${safe(JSON.stringify(q))}${END}`;
}

export function answersMarker(a: UpdateAnswers): string {
  return `${ANSWERS_TAG}${safe(JSON.stringify(a))}${END}`;
}

/** The JSON between a marker's tag and ` -->` (string search, no regex). */
function parseMarker<T>(tag: string, body: string | null): T | null {
  if (!body) return null;
  const start = body.indexOf(tag);
  if (start === -1) return null;
  const from = start + tag.length;
  const end = body.indexOf(END, from);
  if (end === -1) return null;
  try {
    return JSON.parse(body.slice(from, end)) as T;
  } catch {
    return null;
  }
}

/** Validated: anything malformed is ignored rather than shown. */
export function parseQuestions(body: string | null): UpdateQuestions | null {
  const q = parseMarker<UpdateQuestions>(QUESTIONS_TAG, body);
  if (!q || typeof q.id !== "string" || !Array.isArray(q.questions))
    return null;
  const questions = q.questions.filter(
    (x) =>
      typeof x.question === "string" &&
      Array.isArray(x.options) &&
      x.options.length >= 2 &&
      x.options.every((o) => typeof o.label === "string"),
  );
  return questions.length > 0
    ? {
        id: q.id,
        questions: questions.map((x) => ({
          question: x.question,
          header: String(x.header || "Question").slice(0, 12),
          multiSelect: x.multiSelect === true,
          options: x.options.slice(0, 4).map((o) => ({
            label: o.label,
            ...(typeof o.description === "string"
              ? { description: o.description }
              : {}),
          })),
        })),
      }
    : null;
}

export function parseAnswers(body: string | null): UpdateAnswers | null {
  const a = parseMarker<UpdateAnswers>(ANSWERS_TAG, body);
  if (!a || typeof a.id !== "string" || !Array.isArray(a.answers)) return null;
  return {
    id: a.id,
    answers: a.answers.filter(
      (x) => typeof x.question === "string" && typeof x.answer === "string",
    ),
  };
}
