# Testing

What each test layer covers, how to read a CI run, and what to do with a flaky
test. Commands are in [`CLAUDE.md` → Commands](../CLAUDE.md#commands); the
Playwright setup is in [`tooling/web-e2e/README.md`](../tooling/web-e2e/README.md).

## The layers

| Layer            | Command                                      | What it proves                                                                                                                                  | Needs          |
| ---------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Static           | `pnpm typecheck`, `pnpm lint`, `pnpm format` | The code compiles and follows the kit's rules (bundle safety, env access, module boundaries).                                                   | Nothing        |
| Unit             | `pnpm test`                                  | Pure logic, and the generated files match their sources (module registries, inlined migrations, module docs).                                   | Nothing        |
| Database         | `pnpm test:rls`                              | Row Level Security isolates users, query plans use indexes, and Supabase's advisors report no warnings (strict in the kit, advisory in an app). | Local Supabase |
| End to end       | `pnpm test:e2e`                              | The product works in a browser, from a new founder's first sign-up to billing. Outside services are stubbed.                                    | Local Supabase |
| Official modules | `pnpm mod ci <module>`                       | Each official module installs into a clean kit and passes its own checks. Kit repository only.                                                  | Local Supabase |

CI runs all of them on every pull request and on `main`. The end-to-end suite
runs against a **production build** there (`E2E_SERVER=prod`), because that is
what ships. In the kit's own repository a second job runs the founder setup and
the smoke spec on `next dev`, so a new clone's first run stays covered.

Put a test in the lowest layer that can catch the defect. A rule about data
access belongs in the database layer, not in a browser test.

## Reading a CI run

1. **Which job failed.** `lint`, `format`, `typecheck`, `test` and `license`
   fail fast and name the file. `pnpm lint` runs at most two ESLint processes
   at once (`--concurrency=2`): each typed-lint process holds the workspace's
   types in memory, and more of them in parallel can outgrow a 2-core, 7 GB
   runner, swap and hit the job's time limit, with no error in the log. `integration` is the gate over the database and
   end-to-end jobs.
2. **The run report.** The end-to-end job's summary page lists failed tests,
   retried tests, skipped tests with their reasons, the 10 slowest tests, the
   duration and the lowest free memory
   (`tooling/web-e2e/run-report.ts`). The same text is in the job log.
3. **The Playwright report.** Every run uploads `playwright-report` (kept 7
   days). It holds a trace for each test that was retried.
   - **"This page couldn't load".** That screen means a browser exception, which
     it hides. A failed test prints the exceptions its pages threw under
     `Browser exceptions in "<test>"` in the job log; the report attaches them as
     `browser-exceptions`. Specs get this by importing `test` and `expect` from
     `src/helpers/test.ts`, not from `@playwright/test`.
4. **A lost runner.** If the job stopped without a test failure, read the
   `[mem]` lines the job logs every 30 seconds. They show used and available
   memory, swap, free disk and the largest processes.

To reproduce a failure on your machine:

```bash
E2E_SERVER=prod pnpm test:e2e src/profile.spec.ts:42   # stop any server on :3000 first
```

Re-run a failed job once at most. If it passes without a code change, a test
is flaky: treat it as below.

## Flaky tests

A flaky test fails and then passes with no code change. CI retries a failed
test once, so a flaky test shows up as **Retried** in the run report while the
run stays green.

**A flaky test is a defect. It gets an owner and a fix; it is never skipped.**

1. **Open an issue** that names the test (`file:line`), quotes the first
   failure from the run report and links the run. The owner is the author of
   the change that introduced it, or else the maintainer.
2. **Reproduce it** by repeating the test without retries:

   ```bash
   E2E_SERVER=prod pnpm test:e2e src/profile.spec.ts:42 --repeat-each=20 --retries=0
   ```

3. **Fix the cause** within 2 working days. The usual causes:
   - The test acts before the page is ready. Wait for the thing the user would
     see (`await expect(locator).toBeVisible()`), not for a fixed time or for
     the network to go quiet.
   - Two tests share state: the same user, the same row, the same email inbox.
     Give each test its own.
   - The test depends on the clock, on ordering, or on another test having run.
   - The product has a real race. Then the fix is in the product.
4. **Close the issue** when 20 repeats pass and the fix is merged.

Don't hide a flaky test: no `test.skip` or `test.fixme`, no extra retries, no
longer timeout without a measured reason. A hidden flaky test still fails for
users.

### Why one retry

A retry costs seconds. Re-running the job costs the whole run again, and in an
app on a private repository that is billed. One retry keeps a rare timing
failure from blocking a merge, and the run report makes sure it is still seen.
More retries would only hide tests that fail often. In 15 release runs on the
production build, no test needed a second retry.

## Skipped tests

A test may skip itself only for a stated reason, such as a key the run doesn't
have (`test.skip(!key, "no STRIPE_SECRET_KEY")`). The run report lists every
skipped test with its reason. A test that never runs anywhere should be
deleted.

## Targets

| Measure                                                                             | Target             |
| ----------------------------------------------------------------------------------- | ------------------ |
| `integration` runs that fail without a defect (a lost runner, or green on a re-run) | Under 5%           |
| Time to a verdict on a pull request in the kit's repository                         | 15 minutes or less |
| Runs with a retried test                                                            | 1 in 10 or fewer   |
| Commits on `main` with a CI verdict                                                 | All                |
