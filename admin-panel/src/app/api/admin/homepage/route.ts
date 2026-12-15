import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { toIsoOrNull } from "@/lib/firebase-admin";
import {
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageFeature,
  isValidHexColor,
  isValidHttpUrl,
  normalizeHomepageConfig
} from "@/lib/homepage-config";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "website:read");
  if (!guard.ok) return guard.response;

  const snap = await guard.db.collection("public_site_config").doc("homepage").get();
  const data = snap.exists ? (snap.data() as Record<string, unknown>) : null;
  const updatedAt = toIsoOrNull(data?.updatedAt) ?? undefined;

  return NextResponse.json({
    config: normalizeHomepageConfig(data, updatedAt)
  });
}

export async function PUT(req: Request) {
  const guard = await requireAdminSession(req, "website:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const colorFields = [
    "primaryColor",
    "accentColor",
    "heroFromColor",
    "heroToColor",
    "pageBackgroundColor"
  ] as const;

  for (const field of colorFields) {
    if (body[field] !== undefined && !isValidHexColor(body[field])) {
      return NextResponse.json(
        { error: `Invalid hex color for ${field}. Use 6-digit hex like #123C2D.` },
        { status: 400 }
      );
    }
  }

  const appDownloadEnabled = Boolean(body.appDownloadEnabled);
  const rawUrl = String(body.appDownloadUrl ?? "").trim();
  if (rawUrl && !isValidHttpUrl(rawUrl)) {
    return NextResponse.json(
      { error: "Android App download link must start with https:// or http://." },
      { status: 400 }
    );
  }
  if (appDownloadEnabled && !isValidHttpUrl(rawUrl)) {
    return NextResponse.json(
      { error: "Enter a valid Android App download URL before enabling the download button." },
      { status: 400 }
    );
  }

  const rawFeatures = Array.isArray(body.features) ? body.features : [];
  const cleanFeatures: HomepageFeature[] = DEFAULT_HOMEPAGE_CONFIG.features.map((def, idx) => {
    const item = rawFeatures[idx] as Record<string, unknown> | undefined;
    const title = String(item?.title ?? "").trim().slice(0, 80) || def.title;
    const desc = String(item?.desc ?? "").trim().slice(0, 320) || def.desc;
    return { title, desc };
  });

  const payload = {
    heroBadge: String(body.heroBadge ?? DEFAULT_HOMEPAGE_CONFIG.heroBadge).trim().slice(0, 80) || DEFAULT_HOMEPAGE_CONFIG.heroBadge,
    heroTitlePrefix:
      String(body.heroTitlePrefix ?? DEFAULT_HOMEPAGE_CONFIG.heroTitlePrefix).trim().slice(0, 80) ||
      DEFAULT_HOMEPAGE_CONFIG.heroTitlePrefix,
    heroTitleHighlight:
      String(body.heroTitleHighlight ?? DEFAULT_HOMEPAGE_CONFIG.heroTitleHighlight)
        .trim()
        .slice(0, 80) || DEFAULT_HOMEPAGE_CONFIG.heroTitleHighlight,
    heroSubtitle:
      String(body.heroSubtitle ?? DEFAULT_HOMEPAGE_CONFIG.heroSubtitle).trim().slice(0, 360) ||
      DEFAULT_HOMEPAGE_CONFIG.heroSubtitle,
    primaryCtaLabel:
      String(body.primaryCtaLabel ?? DEFAULT_HOMEPAGE_CONFIG.primaryCtaLabel)
        .trim()
        .slice(0, 48) || DEFAULT_HOMEPAGE_CONFIG.primaryCtaLabel,
    secondaryCtaLabel:
      String(body.secondaryCtaLabel ?? DEFAULT_HOMEPAGE_CONFIG.secondaryCtaLabel)
        .trim()
        .slice(0, 48) || DEFAULT_HOMEPAGE_CONFIG.secondaryCtaLabel,
    heroCardTitle:
      String(body.heroCardTitle ?? DEFAULT_HOMEPAGE_CONFIG.heroCardTitle).trim().slice(0, 64) ||
      DEFAULT_HOMEPAGE_CONFIG.heroCardTitle,
    heroCardSubtitle:
      String(body.heroCardSubtitle ?? DEFAULT_HOMEPAGE_CONFIG.heroCardSubtitle)
        .trim()
        .slice(0, 260) || DEFAULT_HOMEPAGE_CONFIG.heroCardSubtitle,
    features: cleanFeatures,
    primaryColor: String(body.primaryColor ?? DEFAULT_HOMEPAGE_CONFIG.primaryColor).trim().toUpperCase(),
    accentColor: String(body.accentColor ?? DEFAULT_HOMEPAGE_CONFIG.accentColor).trim().toUpperCase(),
    heroFromColor: String(body.heroFromColor ?? DEFAULT_HOMEPAGE_CONFIG.heroFromColor).trim().toUpperCase(),
    heroToColor: String(body.heroToColor ?? DEFAULT_HOMEPAGE_CONFIG.heroToColor).trim().toUpperCase(),
    pageBackgroundColor: String(
      body.pageBackgroundColor ?? DEFAULT_HOMEPAGE_CONFIG.pageBackgroundColor
    )
      .trim()
      .toUpperCase(),
    appDownloadEnabled,
    appDownloadUrl: rawUrl,
    appDownloadLabel:
      String(body.appDownloadLabel ?? DEFAULT_HOMEPAGE_CONFIG.appDownloadLabel)
        .trim()
        .slice(0, 48) || DEFAULT_HOMEPAGE_CONFIG.appDownloadLabel,
    appVersionLabel:
      String(body.appVersionLabel ?? DEFAULT_HOMEPAGE_CONFIG.appVersionLabel)
        .trim()
        .slice(0, 40) || DEFAULT_HOMEPAGE_CONFIG.appVersionLabel,
    appReleaseNotes:
      String(body.appReleaseNotes ?? DEFAULT_HOMEPAGE_CONFIG.appReleaseNotes)
        .trim()
        .slice(0, 280) || DEFAULT_HOMEPAGE_CONFIG.appReleaseNotes
  };

  await guard.db
    .collection("public_site_config")
    .doc("homepage")
    .set(
      {
        ...payload,
        updatedByAdminId: guard.admin.id,
        updatedByEmail: guard.admin.email,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "WEBSITE_HOMEPAGE_UPDATED",
    resourceType: "PUBLIC_SITE_CONFIG",
    resourceId: "homepage",
    req,
    metadata: {
      appDownloadEnabled,
      hasAppDownloadUrl: Boolean(rawUrl),
      primaryColor: payload.primaryColor,
      accentColor: payload.accentColor
    }
  });

  return NextResponse.json({
    config: normalizeHomepageConfig(payload, new Date().toISOString())
  });
}

export async function DELETE(req: Request) {
  const guard = await requireAdminSession(req, "website:write");
  if (!guard.ok) return guard.response;

  await guard.db
    .collection("public_site_config")
    .doc("homepage")
    .set({
      ...DEFAULT_HOMEPAGE_CONFIG,
      updatedByAdminId: guard.admin.id,
      updatedByEmail: guard.admin.email,
      updatedAt: FieldValue.serverTimestamp()
    });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "WEBSITE_HOMEPAGE_RESET",
    resourceType: "PUBLIC_SITE_CONFIG",
    resourceId: "homepage",
    req
  });

  return NextResponse.json({
    config: normalizeHomepageConfig(DEFAULT_HOMEPAGE_CONFIG as unknown as Record<string, unknown>, new Date().toISOString())
  });
}
