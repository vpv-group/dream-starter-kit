import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";

import type { FinishInput, UpdateQuestion } from "@acme/mod-kit";
import {
  buildFinishPrompt,
  buildShortFinishPrompt,
  parseQuestions,
  QUESTIONS_FILE,
  questionsMarker,
} from "@acme/mod-kit";

import type { ModulesLock } from "./lock";
import { applyLocal } from "./apply";
import { ci, planKitRefs, readModuleBasics } from "./ci";
import { create } from "./create";
import { docs } from "./docs";
import {
  add,
  eject,
  payloadMigrate,
  remove,
  status,
  statusRows,
  update,
} from "./lifecycle";
import { readLock } from "./lock";
import { ModValidationError } from "./manifests";
import { applyBaseline, baselineOutput, planBaseline } from "./ops/baseline";
import { describeModuleOp, describeOutput } from "./ops/describe";
import { githubClient } from "./ops/github";
import {
  planKitUpdate,
  publishedReleases,
  toGithubOutput,
} from "./ops/kit-update";
import { runMerge, watchDeployment } from "./ops/merge";
import { queueAfterMerge, runQueue } from "./ops/queue";
import { reporter } from "./ops/report";
import {
  keepAppSide,
  resolveGeneratedConflicts,
} from "./ops/resolve-generated";
import { verifyRouteStubs } from "./ops/route-stubs";
import { openSession, sessionOutputs } from "./ops/session";
import {
  dropTombstonedModules,
  prepareRelease,
  stripTombstonedDependencies,
} from "./ops/tombstones";
import { findRepoRoot } from "./paths";
import { registryUrl } from "./registry";
import { sync } from "./sync";

/**
 * Module lifecycle CLI (docs/MODULES-PLAN.md §5). One implementation,
 * two front doors: developers run `pnpm mod <cmd>`, the admin panel's GitHub
 * Actions workflow (module-ops.yml) runs the same commands with --json.
 */
const KIT_REPO = "https://github.com/vpv-group/dream-starter-kit.git";

const HELP = `Usage: pnpm mod <command>

Commands:
  sync                       Regenerate registries, stubs, migrations and env
                             from modules/* (run after any change there).
  create <slug>              Scaffold a new local module.
  docs [slug] [--check]      Write each module skill's generated facts
                             (.claude/skills/<slug>/reference/
                             facts.generated.md); --check fails when stale.
  add <source>…              Vendor modules (each url[#vX.Y.Z] | .zip |
                             dream:<slug>[@x.y.z] | <slug>) from GitHub, a
                             zip, or the Dream registry (paid modules: set
                             DREAM_TOKEN; in module-ops.yml the run signs
                             in by itself).
                             Registry-first: modules the registry lists come
                             from it, with GitHub as fallback. Modules they
                             require that aren't installed come along.
  update <slug> [--to vX.Y.Z] [--from <url|dream:<slug>>] [--continue]
         [--keep-release]  (CI) on a conflict keep the release's file and
                           save your edit under .dream-update/conflicts/
                             Three-way merge a new upstream version over your
                             (possibly modified) vendored copy. --from switches
                             the module's origin (e.g. GitHub → registry).
  remove <slug> [--keep-data]
                             Uninstall: drop migration(s), delete the package,
                             tombstone the lock, regenerate.

  add, update and remove then apply the change to the local stack
  (supabase migration up, pnpm db:gen-types, pnpm cms:gen-types) unless
  --no-apply is passed or this runs in CI.
  list | status [--json] [--check]
                             Installed modules, local modifications, and
                             (--check) upstream update availability.
  ci <module-dir|repo-url[#ref]> [--with <slug>=<source>]… [--no-gates] [--rls]
                             A module repo's CI, from a kit checkout: install
                             the module as \`mod add\` does (aligned versions,
                             kitCompat, required modules from --with, the
                             kit's official-modules.json, then the registry;
                             newest tags incl. release candidates), then
                             typecheck, its lint + format, and the tests.
                             --rls then boots a local Supabase (Docker +
                             Supabase CLI; no stack may be running), applies
                             the migrations and runs the module's tests/rls
                             with the kit's definer-guard and advisor checks.
  ci-plan <module-dir> [--kit-repo <url>] [--github-output]
                             The kit tags a module's CI runs on: the oldest
                             release and the newest version (RCs included)
                             its kitCompat allows.
  eject <slug> --repo <url> [--resume <dir>]
                             Publish a local module to its own GitHub repo.
                             --resume pushes the repo a failed eject kept.
  payload-migrate <slug> <desc>
                             Create a cms migration and relocate it into the
                             module (§3.2 wrapper).
  ops kit-plan [--upstream <url>] [--github-output]
                             Which Dream Starter Kit release to offer (the
                             newest vX.Y.Z tag with a published GitHub
                             Release, never main); fetches it into
                             refs/remotes/upstream/release. Used by
                             module-ops.yml (--github-output prints key=value
                             lines for $GITHUB_OUTPUT instead of JSON).
  ops session --output-file <path>
                             module-ops.yml's sign-in: trades the job's OIDC
                             token for a one-hour repo token + the owner's
                             update settings (appended to <path>).
  ops describe --op <add|update|remove> --before <lock.json> [--slug <slug>]
                [--requested "<source…>"]
                             The PR marker for a module op (key=value lines).
  ops baseline [--upstream <url>] [--apply]
                             A repo with no history shared with the kit: record
                             the kit release matching package.json as an
                             ancestor (merge -s ours, no file changes).
  ops kit-prepare --ref <ref>
                             The commit to merge for a kit release: <ref>, or
                             a commit on top of it that leaves out modules the
                             app removed (modules.lock tombstones). Prints
                             ref=<sha>.
  ops resolve-generated      During a kit merge (run even when it's clean):
                             delete what the release brought back under
                             modules the app removed (modules.lock
                             tombstones), take the release's
                             side of generated files (regenerated afterwards);
                             prints remaining=<files> for a person. If a
                             package.json is conflicted, pnpm won't start:
                             run tooling/mod/node_modules/.bin/tsx
                             tooling/mod/src/cli.ts ops resolve-generated.
                             --keep-app-side: also merge package.json files
                             key by key and keep the app's side of the rest,
                             recording the release's change under
                             .dream-update/conflicts/ (prints kept=<files>).
  ops finish-prompt --input <json> [--short]
                             The prompt for finishing an update PR
                             (FinishInput JSON, @acme/mod-kit update-finish).
  ops finish-questions [--input <file>] [--id <id>]
                             The agent's questions.json as a PR marker.
  ops merge [--approve <pr>] Merge the update PRs that are ready (decideMerge),
                             one per run; label the rest for review; watch
                             the production deploy and report to Meet Dream.
  ops queue [--then "<slug|kit…>"] [--all] [--after-merge <pr>] [--approved]
                             Updates in dependency order: start the ones that
                             can go now, queue the rest on update PRs (their
                             marker's then), started as those merge
                             (ops/queue.ts). --all queues every outdated
                             module; --after-merge hands on a merged PR's queue.
`;

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const flags = new Set(rest.filter((a) => a.startsWith("--")));
  const args = rest.filter((a) => !a.startsWith("--"));
  const flagValue = (name: string): string | undefined => {
    const i = rest.indexOf(name);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const root = findRepoRoot();

  switch (command) {
    case "sync":
      await sync(root);
      return;
    case "docs":
      await docs(root, {
        slug: args.find((a) => !a.startsWith("--")),
        check: args.includes("--check"),
      });
      return;
    case "create":
      if (!args[0]) throw new Error("usage: pnpm mod create <slug>");
      await create(root, args[0]);
      return;
    case "add":
      if (!args[0]) throw new Error("usage: pnpm mod add <url|zip|slug>…");
      await add(root, args);
      applyLocal(root, { noApply: flags.has("--no-apply") });
      return;
    case "update":
      if (!args[0]) throw new Error("usage: pnpm mod update <slug>");
      await update(root, args[0], {
        to: flagValue("--to"),
        from: flagValue("--from"),
        cont: flags.has("--continue"),
        keepRelease: flags.has("--keep-release"),
      });
      applyLocal(root, { noApply: flags.has("--no-apply") });
      return;
    case "remove":
      if (!args[0]) throw new Error("usage: pnpm mod remove <slug>");
      await remove(root, args[0], { keepData: flags.has("--keep-data") });
      applyLocal(root, { noApply: flags.has("--no-apply") });
      return;
    case "list":
      await status(root, { json: flags.has("--json"), checkUpstream: false });
      return;
    case "status":
      await status(root, {
        json: flags.has("--json"),
        checkUpstream: flags.has("--check") || flags.has("--json"),
      });
      return;
    case "ci": {
      if (!args[0])
        throw new Error(
          "usage: pnpm mod ci <module-dir|repo-url[#ref]> [--with <slug>=<source>]… [--no-gates] [--rls]",
        );
      // --with takes a value: collect every one.
      const withArgs = rest.flatMap((a, i) =>
        a === "--with" && rest[i + 1] ? [rest[i + 1] ?? ""] : [],
      );
      const dir = args.find((a) => !withArgs.includes(a)) ?? args[0];
      await ci(root, dir, {
        with: withArgs,
        gates: !flags.has("--no-gates"),
        rls: flags.has("--rls"),
      });
      return;
    }
    case "ci-plan": {
      const kitRepo = flagValue("--kit-repo") ?? KIT_REPO;
      const positional = args.filter((a) => a !== kitRepo);
      if (!positional[0])
        throw new Error(
          "usage: pnpm mod ci-plan <module-dir> [--kit-repo <url>] [--github-output]",
        );
      // eslint-disable-next-line turbo/no-undeclared-env-vars
      const base = process.env.INIT_CWD ?? process.cwd();
      const { slug, kitCompat } = readModuleBasics(
        readFileSync(
          path.join(path.resolve(base, positional[0]), "module.config.ts"),
          "utf8",
        ),
      );
      if (!kitCompat)
        throw new Error(`${slug}: module.config.ts has no kitCompat`);
      const tags = execFileSync(
        "git",
        ["ls-remote", "--tags", "--refs", kitRepo],
        { encoding: "utf8" },
      )
        .split("\n")
        .map((l) => l.split("\t")[1] ?? "")
        .filter(Boolean);
      const refs = planKitRefs(tags, kitCompat);
      if (refs.length === 0) {
        throw new Error(
          `${slug}: no kit release matches kitCompat "${kitCompat}" — tag a release (or vX.Y.Z-rc.N) first`,
        );
      }
      process.stdout.write(
        flags.has("--github-output")
          ? `kit-refs=${JSON.stringify(refs)}\nslug=${slug}\n`
          : `${JSON.stringify({ slug, kitCompat, refs })}\n`,
      );
      return;
    }
    case "eject": {
      const repo = flagValue("--repo");
      if (!args[0] || !repo)
        throw new Error(
          "usage: pnpm mod eject <slug> --repo <url> [--resume <dir>]",
        );
      await eject(root, args[0], repo, { resume: flagValue("--resume") });
      return;
    }
    case "payload-migrate":
      if (!args[0] || !args[1])
        throw new Error("usage: pnpm mod payload-migrate <slug> <desc>");
      await payloadMigrate(root, args[0], args[1]);
      return;
    case "ops": {
      if (args[0] === "session") {
        const out = flagValue("--output-file");
        if (!out)
          throw new Error("usage: pnpm mod ops session --output-file <path>");
        const result = await openSession(registryUrl());
        const { log, output } = sessionOutputs(result);
        process.stdout.write(log);
        appendFileSync(out, output);
        return;
      }
      if (args[0] === "baseline") {
        const plan = planBaseline({
          repoRoot: root,
          upstreamUrl:
            flagValue("--upstream") ??
            "https://github.com/vpv-group/dream-starter-kit.git",
        });
        if (plan.action === "merge" && flags.has("--apply")) {
          applyBaseline(root, plan);
        }
        process.stdout.write(baselineOutput(plan));
        return;
      }
      if (args[0] === "kit-prepare") {
        // module-ops.yml's kit-update job: the commit to merge instead of the
        // release tag, with modules the app removed left out (tombstones.ts).
        const ref = flagValue("--ref");
        if (!ref) throw new Error("usage: mod ops kit-prepare --ref <ref>");
        const { commit, slugs } = prepareRelease(root, ref);
        process.stdout.write(`ref=${commit}\ntombstoned=${slugs.join(" ")}\n`);
        return;
      }
      if (args[0] === "resolve-generated") {
        // Modules the app removed (modules.lock tombstones) stay removed:
        // whatever the release brought back under them goes, conflicted or
        // not, before anything else is resolved or recorded.
        const tombstoned = dropTombstonedModules(root);
        const { resolved, remaining } = resolveGeneratedConflicts(root);
        if (!flags.has("--keep-app-side")) {
          const stripped = stripTombstonedDependencies(root, tombstoned.slugs);
          process.stdout.write(
            `resolved=${[...resolved, ...stripped].join(" ")}\nremaining=${remaining.join(" ")}\ntombstoned=${tombstoned.slugs.join(" ")}\n`,
          );
          return;
        }
        // module-ops.yml: leave no markers. package.json files are merged
        // key by key; any other conflict keeps the app's side and records
        // the release's change in .dream-update/conflicts/.
        const { merged, kept } = keepAppSide(root, remaining);
        const stripped = stripTombstonedDependencies(root, tombstoned.slugs);
        process.stdout.write(
          `resolved=${[...new Set([...resolved, ...merged, ...stripped])].join(" ")}\nremaining=\nkept=${kept.join(" ")}\ntombstoned=${tombstoned.slugs.join(" ")}\n`,
        );
        return;
      }
      if (args[0] === "finish-prompt") {
        // module-ops.yml's finish job: the prompt for the agent, from a JSON
        // file of FinishInput gathered with gh (docs/UPDATING.md →
        // Finishing an update).
        const file = flagValue("--input");
        if (!file)
          throw new Error("usage: mod ops finish-prompt --input <json>");
        const input = JSON.parse(readFileSync(file, "utf8")) as FinishInput;
        process.stdout.write(
          flags.has("--short")
            ? buildShortFinishPrompt(input)
            : buildFinishPrompt(input),
        );
        return;
      }
      if (args[0] === "finish-questions") {
        // The agent's .dream-update/questions.json → the PR comment marker
        // /admin shows as questions (empty output when there are none).
        const file = flagValue("--input") ?? QUESTIONS_FILE;
        let raw: unknown;
        try {
          raw = JSON.parse(readFileSync(path.join(root, file), "utf8"));
        } catch {
          return;
        }
        const marker = questionsMarker({
          id: flagValue("--id") ?? String(Date.now()),
          questions: (raw as { questions?: UpdateQuestion[] }).questions ?? [],
        });
        if (parseQuestions(marker)) process.stdout.write(`${marker}\n`);
        return;
      }
      if (args[0] === "verify-route-stubs") {
        // stdin: changed paths, one per line → stdout: the ones that aren't
        // route pages exactly as `mod sync` generates them.
        const changed = readFileSync(0, "utf8")
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        const bad = await verifyRouteStubs(root, changed);
        process.stdout.write(bad.length ? `${bad.join("\n")}\n` : "");
        return;
      }
      if (args[0] === "describe") {
        const op = flagValue("--op");
        const beforeFile = flagValue("--before");
        if (
          (op !== "add" && op !== "update" && op !== "remove") ||
          !beforeFile
        ) {
          throw new Error(
            "usage: pnpm mod ops describe --op <add|update|remove> --before <lock.json>",
          );
        }
        const before = JSON.parse(
          readFileSync(beforeFile, "utf8"),
        ) as Partial<ModulesLock>;
        const meta = describeModuleOp(
          op,
          before.modules ?? {},
          readLock(root).modules,
          flagValue("--slug"),
          (flagValue("--requested") ?? "").split(/\s+/).filter(Boolean),
          (flagValue("--then") ?? "").split(/\s+/).filter(Boolean),
        );
        process.stdout.write(describeOutput(meta));
        return;
      }
      if (args[0] === "queue") {
        const result = await openSession(registryUrl());
        if (result.status !== "ok") {
          process.stdout.write(sessionOutputs(result).log);
          return;
        }
        const { session } = result;
        process.stdout.write(`::add-mask::${session.githubToken}\n`);
        const gh = githubClient({
          repo: session.repo,
          token: session.githubToken,
        });
        const rows = await statusRows(root, { checkUpstream: true });
        let queued = (flagValue("--then") ?? "").split(/\s+/).filter(Boolean);
        let approved = flags.has("--approved");
        const afterMerge = Number(flagValue("--after-merge") ?? "");
        if (Number.isInteger(afterMerge) && afterMerge > 0) {
          const handed = queueAfterMerge(await gh.getPull(afterMerge));
          queued = [...queued, ...handed.queued];
          approved = approved || handed.approved;
        }
        if (flags.has("--all")) {
          queued = [
            ...queued,
            ...rows.filter((r) => r.updateAvailable).map((r) => r.slug),
          ];
        }
        if (queued.length === 0) {
          console.log("Nothing queued.");
          return;
        }
        // This run's own id, so it isn't counted as an update in flight.
        // eslint-disable-next-line turbo/no-undeclared-env-vars
        const selfRunId = Number(process.env.GITHUB_RUN_ID ?? "");
        const plan = await runQueue({
          gh,
          rows,
          settings: session.settings,
          queued,
          approved,
          ...(Number.isInteger(selfRunId) && selfRunId > 0
            ? { selfRunId }
            : {}),
          log: (line) => process.stdout.write(`${line}\n`),
        });
        process.stdout.write(`${JSON.stringify(plan)}\n`);
        return;
      }
      if (args[0] === "merge") {
        const registry = registryUrl();
        const result = await openSession(registry);
        if (result.status !== "ok") {
          process.stdout.write(sessionOutputs(result).log);
          return;
        }
        const { session } = result;
        process.stdout.write(`::add-mask::${session.githubToken}\n`);
        const gh = githubClient({
          repo: session.repo,
          token: session.githubToken,
        });
        const log = (line: string) => process.stdout.write(`${line}\n`);
        const approve = Number(flagValue("--approve") ?? "");
        const outcomes = await runMerge({
          gh,
          session,
          ...(Number.isInteger(approve) && approve > 0
            ? { approvePr: approve }
            : {}),
          report: reporter(registry, process.env, fetch, log),
          watchDeploy: (sha) =>
            watchDeployment(gh, sha, {
              healthUrl: session.site.url
                ? `${session.site.url.replace(/\/+$/, "")}/api/health/db`
                : null,
            }),
          log,
        });
        process.stdout.write(`${JSON.stringify(outcomes)}\n`);
        return;
      }
      if (args[0] !== "kit-plan") {
        throw new Error(
          "usage: pnpm mod ops kit-plan|session|merge (see pnpm mod help)",
        );
      }
      const upstreamUrl =
        flagValue("--upstream") ??
        "https://github.com/vpv-group/dream-starter-kit.git";
      const plan = planKitUpdate({
        repoRoot: root,
        upstreamUrl,
        // module-ops.yml's job token; the kit repo is public, so it's only
        // for the API rate limit.
        published: await publishedReleases(upstreamUrl, {
          // eslint-disable-next-line turbo/no-undeclared-env-vars
          token: process.env.TOKEN ?? process.env.GH_TOKEN,
        }),
      });
      // --github-output: key=value lines to append to $GITHUB_OUTPUT.
      process.stdout.write(
        flags.has("--github-output")
          ? toGithubOutput(plan)
          : `${JSON.stringify(plan)}\n`,
      );
      return;
    }
    case undefined:
    case "help":
    case "--help":
      console.log(HELP);
      return;
    default:
      console.error(`Unknown command "${command}".\n\n${HELP}`);
      process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  if (err instanceof ModValidationError) {
    console.error(`\nmod: validation failed — ${err.message}\n`);
  } else {
    console.error(err instanceof Error ? `mod: ${err.message}` : err);
  }
  // In module-ops.yml: the run's annotation says why, not just "exit code 1"
  // (/admin links to it).
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  if (process.env.GITHUB_ACTIONS === "true") {
    const msg = (err instanceof Error ? err.message : String(err))
      .replace(/%/g, "%25")
      .replace(/\r/g, "%0D")
      .replace(/\n/g, "%0A");
    console.log(`::error title=Module operation failed::${msg}`);
  }
  process.exitCode = 1;
});
