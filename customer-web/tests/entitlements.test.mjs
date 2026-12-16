import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDir, "..");
const outDir = path.join(projectRoot, ".tmp-entitlements-test");

fs.rmSync(outDir, { recursive: true, force: true });
execFileSync(
  path.join(projectRoot, "node_modules/.bin/tsc"),
  [
    path.join(projectRoot, "src/lib/entitlements.ts"),
    "--outDir",
    outDir,
    "--module",
    "commonjs",
    "--target",
    "es2022",
    "--moduleResolution",
    "node",
    "--esModuleInterop",
    "--skipLibCheck"
  ],
  { stdio: "inherit", cwd: projectRoot }
);

const {
  DEFAULT_GRACE_PERIOD_DAYS,
  defaultPlanQuotas,
  isUnlimitedQuota,
  resolveEffectiveEntitlements
} = require(path.join(outDir, "entitlements.js"));

const DAY_MS = 86_400_000;
const BASE_NOW = 1_750_000_000_000;

test("canonical 5-quota defaults match FREE, STARTER, PROFESSIONAL, and BUSINESS_PLUS", () => {
  const free = defaultPlanQuotas("FREE");
  assert.deepEqual(free, {
    maxProducts: 20,
    maxBusinesses: 1,
    maxBranches: 1,
    maxStaff: 2,
    monthlyExportLimit: 5
  });

  const starter = defaultPlanQuotas("STARTER");
  assert.deepEqual(starter, {
    maxProducts: 500,
    maxBusinesses: 1,
    maxBranches: 2,
    maxStaff: 5,
    monthlyExportLimit: 50
  });

  const pro = defaultPlanQuotas("PROFESSIONAL");
  assert.equal(isUnlimitedQuota(pro.maxProducts), true);
  assert.equal(pro.maxBusinesses, 3);
  assert.equal(pro.maxBranches, 5);
  assert.equal(pro.maxStaff, 20);
  assert.equal(isUnlimitedQuota(pro.monthlyExportLimit), true);

  const bizPlus = defaultPlanQuotas("BUSINESS_PLUS");
  assert.equal(isUnlimitedQuota(bizPlus.maxProducts), true);
  assert.equal(bizPlus.maxBusinesses, 10);
  assert.equal(isUnlimitedQuota(bizPlus.maxBranches), true);
  assert.equal(isUnlimitedQuota(bizPlus.maxStaff), true);
  assert.equal(isUnlimitedQuota(bizPlus.monthlyExportLimit), true);
});

test("overdue paid plan inside 5-day grace preserves paid quotas and flags grace", () => {
  assert.equal(DEFAULT_GRACE_PERIOD_DAYS, 5);
  const ent = resolveEffectiveEntitlements(
    {
      id: "u1",
      userId: "u1",
      planCode: "PROFESSIONAL",
      billingCycle: "MONTHLY",
      status: "ACTIVE",
      startedAt: BASE_NOW - 32 * DAY_MS,
      renewsAt: BASE_NOW - 2 * DAY_MS,
      updatedAt: BASE_NOW - 32 * DAY_MS
    },
    [],
    BASE_NOW
  );

  assert.equal(ent.effectivePlanCode, "PROFESSIONAL");
  assert.equal(ent.effectiveStatus, "GRACE");
  assert.equal(ent.isGracePeriod, true);
  assert.equal(ent.downgradedToFree, false);
  assert.equal(ent.graceDaysRemaining, 3);
  assert.equal(ent.limits.maxBranches, 5);
  assert.equal(ent.limits.maxStaff, 20);
});

test("overdue paid plan past 5-day grace automatically downgrades effective limits to FREE", () => {
  const ent = resolveEffectiveEntitlements(
    {
      id: "u1",
      userId: "u1",
      planCode: "STARTER",
      billingCycle: "MONTHLY",
      status: "ACTIVE",
      startedAt: BASE_NOW - 37 * DAY_MS,
      renewsAt: BASE_NOW - 7 * DAY_MS,
      updatedAt: BASE_NOW - 37 * DAY_MS
    },
    [],
    BASE_NOW
  );

  assert.equal(ent.rawPlanCode, "STARTER");
  assert.equal(ent.effectivePlanCode, "FREE");
  assert.equal(ent.effectiveStatus, "EXPIRED");
  assert.equal(ent.isExpired, true);
  assert.equal(ent.downgradedToFree, true);
  assert.equal(ent.limits.maxProducts, 20);
  assert.equal(ent.limits.maxBranches, 1);
  assert.equal(ent.limits.maxStaff, 2);
  assert.equal(ent.limits.monthlyExportLimit, 5);
});
