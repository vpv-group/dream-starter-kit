import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildCiEnv,
  buildLocalEnv,
  commentOutEmpty,
  doneMessage,
  envStackMismatches,
  isCiEnv,
  parseSupabaseConfig,
  parseSupabaseStatus,
  stackAddresses,
  supabaseContainerName,
  withPgHostPort,
} from "./env-writer";

const STATUS_OUTPUT = `ANON_KEY="anon.jwt"
API_URL="http://127.0.0.1:54321"
DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
S3_PROTOCOL_ACCESS_KEY_ID="s3-id"
S3_PROTOCOL_ACCESS_KEY_SECRET="s3-secret"
SERVICE_ROLE_KEY="service.jwt"
`;
const status = parseSupabaseStatus(STATUS_OUTPUT);
const config = parseSupabaseConfig(
  readFileSync(
    fileURLToPath(new URL("../../../supabase/config.toml", import.meta.url)),
    "utf8",
  ),
);

/** A second checkout: own project_id, every port moved to 564xx. */
const MOVED_STATUS = `ANON_KEY="anon.jwt"
API_URL="http://127.0.0.1:56421"
DB_URL="postgresql://postgres:postgres@127.0.0.1:56422/postgres"
STUDIO_URL="http://127.0.0.1:56423"
MAILPIT_URL="http://127.0.0.1:56424"
SERVICE_ROLE_KEY="service.jwt"
`;
const movedStatus = parseSupabaseStatus(MOVED_STATUS);
const movedConfig = parseSupabaseConfig(`project_id = "dream-wt"

[api]
port = 56421

[db]
port = 56422

[studio]
port = 56423

[inbucket]
port = 56424
smtp_port = 56425
`);

describe("parseSupabaseStatus", () => {
  it('reads KEY="value" lines and ignores the rest', () => {
    expect(
      parseSupabaseStatus('Stopped services: [x]\nANON_KEY="a"\nPLAIN=b\n'),
    ).toEqual({ ANON_KEY: "a", PLAIN: "b" });
  });
});

describe("buildLocalEnv (local + cloud profiles)", () => {
  const example = [
    "# NEXT_PUBLIC_SUPABASE_URL=",
    "# NEXT_PUBLIC_SUPABASE_ANON_KEY=",
    'EXPO_PUBLIC_SUPABASE_ANON_KEY=""',
    'SUPABASE_SERVICE_ROLE_KEY=""',
    'PAYLOAD_SECRET=""',
    'S3_ACCESS_KEY_ID=""',
    'S3_SECRET_ACCESS_KEY=""',
    'CRON_SECRET=""',
    'AI_GATEWAY_API_KEY=""',
    '# STRIPE_WEBHOOK_SECRET=""',
    'STRIPE_SECRET_KEY=""',
    'KEEP_ME="set"',
    "",
  ].join("\n");

  it("fills the local keys and comments out what stays empty", () => {
    expect(buildLocalEnv({ example, status, config, payloadSecret: "p$1" }))
      .toMatchInlineSnapshot(`
        "NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321"
        NEXT_PUBLIC_SUPABASE_ANON_KEY="anon.jwt"
        EXPO_PUBLIC_SUPABASE_ANON_KEY="anon.jwt"
        SUPABASE_SERVICE_ROLE_KEY="service.jwt"
        PAYLOAD_SECRET="p$1"
        S3_ACCESS_KEY_ID="s3-id"
        S3_SECRET_ACCESS_KEY="s3-secret"
        CRON_SECRET="local-dev-cron-secret"
        AI_GATEWAY_API_KEY="dummy-local-key-not-real"
        STRIPE_WEBHOOK_SECRET="whsec_e2e_test_secret"
        # STRIPE_SECRET_KEY=""
        KEEP_ME="set"
        "
      `);
  });

  it("writes this stack's Mailpit URL for the app's inbox hint", () => {
    const real = readFileSync(
      fileURLToPath(new URL("../../../.env.example", import.meta.url)),
      "utf8",
    );
    const lines = (st: typeof status, cfg: typeof config) =>
      buildLocalEnv({
        example: real,
        status: st,
        config: cfg,
        payloadSecret: "x",
      }).split("\n");
    expect(lines(movedStatus, movedConfig)).toContain(
      'NEXT_PUBLIC_LOCAL_MAILPIT_URL="http://127.0.0.1:56424"',
    );
    expect(lines(status, config)).toContain(
      'NEXT_PUBLIC_LOCAL_MAILPIT_URL="http://127.0.0.1:54324"',
    );
  });

  it("produces a schema-safe .env from the real .env.example", () => {
    const real = readFileSync(
      fileURLToPath(new URL("../../../.env.example", import.meta.url)),
      "utf8",
    );
    const out = buildLocalEnv({
      example: real,
      status,
      config,
      payloadSecret: "x",
    });
    expect(out).not.toMatch(/^[A-Z][A-Z0-9_]*=""$/m);
    for (const line of [
      'NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321"',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY="anon.jwt"',
      'SUPABASE_SERVICE_ROLE_KEY="service.jwt"',
      'PAYLOAD_SECRET="x"',
    ]) {
      expect(out.split("\n")).toContain(line);
    }
  });

  it("leaves the default stack's addresses exactly as .env.example has them", () => {
    const real = readFileSync(
      fileURLToPath(new URL("../../../.env.example", import.meta.url)),
      "utf8",
    );
    const out = buildLocalEnv({
      example: real,
      status,
      config,
      payloadSecret: "x",
    }).split("\n");
    for (const key of [
      "EXPO_PUBLIC_SUPABASE_URL",
      "SUPABASE_DB_URL",
      "PAYLOAD_DATABASE_URL",
      "S3_ENDPOINT",
      "SMTP_HOST",
      "SMTP_PORT",
    ]) {
      const line = real.split("\n").find((l) => l.startsWith(`${key}=`));
      expect(line).toBeDefined();
      expect(out).toContain(line);
    }
  });

  it("points every address at a stack on moved ports", () => {
    const real = readFileSync(
      fileURLToPath(new URL("../../../.env.example", import.meta.url)),
      "utf8",
    );
    const out = buildLocalEnv({
      example: real,
      status: movedStatus,
      config: movedConfig,
      payloadSecret: "x",
    });
    const values = out
      .split("\n")
      .filter((l) => !l.startsWith("#") && /543\d\d/.test(l));
    expect(values).toEqual([]);
    for (const line of [
      'NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:56421"',
      'EXPO_PUBLIC_SUPABASE_URL="http://127.0.0.1:56421"',
      'SUPABASE_DB_URL="postgresql://postgres:postgres@127.0.0.1:56422/postgres"',
      'PAYLOAD_DATABASE_URL="postgresql://payload_cms:payload_local_dev_only@127.0.0.1:56422/postgres?options=-c%20search_path%3Dcms"',
      'S3_ENDPOINT="http://127.0.0.1:56421/storage/v1/s3"',
      'SMTP_HOST="127.0.0.1"',
      'SMTP_PORT="56425"',
    ]) {
      expect(out.split("\n")).toContain(line);
    }
  });

  it("comments SMTP out when config.toml exposes no Mailpit SMTP port", () => {
    const out = buildLocalEnv({
      example: 'SMTP_HOST="127.0.0.1"\nSMTP_PORT="54325"\n',
      status: movedStatus,
      config: { ...movedConfig, smtpPort: undefined },
      payloadSecret: "x",
    });
    expect(out).toBe('# SMTP_HOST=""\n# SMTP_PORT=""\n');
  });

  it("fails loudly when the stack isn't running", () => {
    expect(() =>
      buildLocalEnv({ example, status: {}, config, payloadSecret: "x" }),
    ).toThrow(/ANON_KEY/);
  });
});

describe("commentOutEmpty", () => {
  it('only touches KEY="" lines', () => {
    expect(commentOutEmpty('A=""\nB="1"\n# C=""\n')).toBe(
      '# A=""\nB="1"\n# C=""\n',
    );
  });
});

describe("buildCiEnv (ci profile)", () => {
  it("mirrors a fresh hosted project", () => {
    const out = buildCiEnv(status, config);
    const values = out.split("\n").filter((l) => l && !l.startsWith("#"));
    expect(values).toMatchInlineSnapshot(`
      [
        "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY=anon.jwt",
        "SUPABASE_SERVICE_ROLE_KEY=service.jwt",
        "SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres?sslmode=require",
        "NEXT_PUBLIC_APP_URL=http://localhost:3000",
        "AI_GATEWAY_API_KEY=dummy-ci-key-not-real",
        "EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321",
        "EXPO_PUBLIC_SUPABASE_ANON_KEY=anon.jwt",
        "EXPO_PUBLIC_API_URL=http://localhost:3000",
        "STRIPE_WEBHOOK_SECRET=whsec_e2e_test_secret",
        "NEXT_PUBLIC_CMS_URL=http://localhost:3000",
        "S3_ENDPOINT=http://127.0.0.1:54321/storage/v1/s3",
        "S3_REGION=local",
        "S3_ACCESS_KEY_ID=stub",
        "S3_SECRET_ACCESS_KEY=anon.jwt",
        "S3_BUCKET=cms-media",
        "SMTP_HOST=127.0.0.1",
        "SMTP_PORT=54325",
      ]
    `);
    expect(out).not.toMatch(/^PAYLOAD_(SECRET|DATABASE_URL)=/m);
  });

  it("appends sslmode to a DB URL that already has parameters", () => {
    expect(
      buildCiEnv({ ...status, DB_URL: "postgresql://h/db?x=1" }, config),
    ).toContain("SUPABASE_DB_URL=postgresql://h/db?x=1&sslmode=require");
  });
});

describe("buildCiEnv on moved ports", () => {
  it("takes every address from the running stack and config.toml", () => {
    const out = buildCiEnv(movedStatus, movedConfig);
    expect(out).not.toMatch(/543\d\d/);
    for (const line of [
      "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:56421",
      "SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:56422/postgres?sslmode=require",
      "EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:56421",
      "S3_ENDPOINT=http://127.0.0.1:56421/storage/v1/s3",
      "SMTP_HOST=127.0.0.1",
      "SMTP_PORT=56425",
    ]) {
      expect(out.split("\n")).toContain(line);
    }
  });

  it("needs DB_URL rather than guessing the default port", () => {
    const { DB_URL: _, ...noDb } = movedStatus;
    expect(() => buildCiEnv(noDb, movedConfig)).toThrow(/DB_URL/);
  });

  it("leaves SMTP out when config.toml exposes no Mailpit SMTP port", () => {
    expect(
      buildCiEnv(movedStatus, { ...movedConfig, smtpPort: undefined }),
    ).not.toMatch(/^SMTP_/m);
  });
});

describe("parseSupabaseConfig", () => {
  it("reads the kit's config.toml", () => {
    expect(config).toEqual({
      projectId: "dream-starter-kit",
      studioPort: 54323,
      mailpitPort: 54324,
      smtpPort: 54325,
    });
  });

  it("reads moved ports and skips commented-out keys", () => {
    expect(movedConfig).toEqual({
      projectId: "dream-wt",
      studioPort: 56423,
      mailpitPort: 56424,
      smtpPort: 56425,
    });
    expect(
      parseSupabaseConfig(
        'project_id = "x" # note\n[inbucket]\nport = 1\n# smtp_port = 2\n',
      ),
    ).toEqual({
      projectId: "x",
      studioPort: undefined,
      mailpitPort: 1,
      smtpPort: undefined,
    });
  });

  it("fails without a project_id", () => {
    expect(() => parseSupabaseConfig("[db]\nport = 1\n")).toThrow(/project_id/);
  });

  it("lets SUPABASE_PROJECT_ID override project_id, like the Supabase CLI", () => {
    expect(
      parseSupabaseConfig('project_id = "from-toml"\n', {
        SUPABASE_PROJECT_ID: "from-env",
      }).projectId,
    ).toBe("from-env");
    expect(
      parseSupabaseConfig('project_id = "from-toml"\n', {
        SUPABASE_PROJECT_ID: " ",
      }).projectId,
    ).toBe("from-toml");
    expect(
      parseSupabaseConfig("[db]\nport = 1\n", {
        SUPABASE_PROJECT_ID: "only-env",
      }).projectId,
    ).toBe("only-env");
  });
});

describe("supabaseContainerName", () => {
  it("names this checkout's container, cleaned up like the Supabase CLI", () => {
    expect(supabaseContainerName("db", "dream-starter-kit")).toBe(
      "supabase_db_dream-starter-kit",
    );
    expect(supabaseContainerName("kong", "dream-wt")).toBe(
      "supabase_kong_dream-wt",
    );
    expect(supabaseContainerName("db", "-my wt!")).toBe("supabase_db_my_wt_");
  });
});

describe("stackAddresses", () => {
  it("prefers supabase status, then config.toml", () => {
    expect(stackAddresses(movedStatus, movedConfig)).toEqual({
      apiUrl: "http://127.0.0.1:56421",
      dbUrl: "postgresql://postgres:postgres@127.0.0.1:56422/postgres",
      studioUrl: "http://127.0.0.1:56423",
      mailpitUrl: "http://127.0.0.1:56424",
      smtpHost: "127.0.0.1",
      smtpPort: 56425,
    });
    const { STUDIO_URL: _s, MAILPIT_URL: _m, ...bare } = movedStatus;
    expect(stackAddresses(bare, movedConfig)).toMatchObject({
      studioUrl: "http://127.0.0.1:56423",
      mailpitUrl: "http://127.0.0.1:56424",
    });
    expect(
      stackAddresses(
        { ...bare, INBUCKET_URL: "http://127.0.0.1:9" },
        movedConfig,
      ).mailpitUrl,
    ).toBe("http://127.0.0.1:9");
  });
});

describe("withPgHostPort", () => {
  it("swaps host:port and keeps the role, path and options", () => {
    expect(
      withPgHostPort(
        "postgresql://payload_cms:pw@127.0.0.1:54322/postgres?options=-c%20search_path%3Dcms",
        "postgresql://postgres:postgres@127.0.0.1:56422/postgres",
      ),
    ).toBe(
      "postgresql://payload_cms:pw@127.0.0.1:56422/postgres?options=-c%20search_path%3Dcms",
    );
    expect(withPgHostPort("not a url", "postgresql://h:1/db")).toBe(
      "not a url",
    );
  });
});

describe("envStackMismatches", () => {
  const moved = stackAddresses(movedStatus, movedConfig);
  const real = readFileSync(
    fileURLToPath(new URL("../../../.env.example", import.meta.url)),
    "utf8",
  );

  it("accepts an .env written for the running stack", () => {
    const env = buildLocalEnv({
      example: real,
      status: movedStatus,
      config: movedConfig,
      payloadSecret: "x",
    });
    expect(envStackMismatches(env, moved)).toEqual([]);
    expect(
      envStackMismatches(buildCiEnv(movedStatus, movedConfig), moved),
    ).toEqual([]);
    expect(
      envStackMismatches(
        buildLocalEnv({ example: real, status, config, payloadSecret: "x" }),
        stackAddresses(status, config),
      ),
    ).toEqual([]);
  });

  it("names each line that points at another stack", () => {
    const env = buildLocalEnv({
      example: real,
      status,
      config,
      payloadSecret: "x",
    });
    expect(envStackMismatches(env, moved)).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL is http://127.0.0.1:54321, the running stack's API is http://127.0.0.1:56421",
      "SUPABASE_DB_URL connects to 127.0.0.1:54322, the running stack's database is 127.0.0.1:56422",
      "PAYLOAD_DATABASE_URL connects to 127.0.0.1:54322, the running stack's database is 127.0.0.1:56422",
      "SMTP_PORT is 54325, the running stack's Mailpit SMTP port is 56425",
    ]);
  });

  it("treats localhost as 127.0.0.1 and ignores unset or remote SMTP", () => {
    expect(
      envStackMismatches(
        [
          "NEXT_PUBLIC_SUPABASE_URL=http://localhost:56421",
          "# SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres",
          'SMTP_HOST="smtp.example.com"',
          'SMTP_PORT="587"',
        ].join("\n"),
        moved,
      ),
    ).toEqual([]);
  });
});

describe("doneMessage", () => {
  it("prints the stack's real ports", () => {
    expect(doneMessage(stackAddresses(status, config))).toBe(
      "done — app: pnpm dev:next (:3000) · Supabase Studio :54323 · Mailpit :54324",
    );
    expect(doneMessage(stackAddresses(movedStatus, movedConfig))).toBe(
      "done — app: pnpm dev:next (:3000) · Supabase Studio :56423 · Mailpit :56424",
    );
  });
});

describe("isCiEnv", () => {
  it("recognizes a ci-profile .env so local and cloud replace it", () => {
    expect(
      isCiEnv(buildCiEnv(parseSupabaseStatus(STATUS_OUTPUT), config)),
    ).toBe(true);
    expect(isCiEnv("AI_GATEWAY_API_KEY=dummy-ci-key-not-real\n")).toBe(true);
    expect(isCiEnv("NEXT_PUBLIC_SUPABASE_URL=x\nPAYLOAD_SECRET=y\n")).toBe(
      false,
    );
  });
});

describe("SUPABASE_JWT_SECRET (module MCP tools act as the caller)", () => {
  const withJwt = parseSupabaseStatus(
    `${STATUS_OUTPUT}JWT_SECRET="local-jwt-secret-at-least-32-characters"\n`,
  );

  it("is filled in locally when the CLI reports it, else left commented", () => {
    const example = '# SUPABASE_JWT_SECRET="example"\nPAYLOAD_SECRET=""\n';
    expect(
      buildLocalEnv({ example, status: withJwt, config, payloadSecret: "p" }),
    ).toContain(
      'SUPABASE_JWT_SECRET="local-jwt-secret-at-least-32-characters"',
    );
    expect(
      buildLocalEnv({ example, status, config, payloadSecret: "p" }),
    ).toContain('# SUPABASE_JWT_SECRET="example"');
  });

  it("is written into the CI env when reported", () => {
    expect(buildCiEnv(withJwt, config)).toContain(
      "SUPABASE_JWT_SECRET=local-jwt-secret-at-least-32-characters",
    );
    expect(buildCiEnv(status, config)).not.toContain("SUPABASE_JWT_SECRET");
  });
});
