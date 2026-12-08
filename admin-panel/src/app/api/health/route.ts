import { NextResponse } from "next/server";
import { ensureCoreSeedData, getFirebaseAdmin } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const conn = getFirebaseAdmin();
    if (!conn.configured || !conn.db) {
      return NextResponse.json({
        firebaseConfigured: false,
        schemaReady: false,
        bootstrapNeeded: false,
        passcodeRequired: Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE ?? "").trim()),
        message:
          conn.configError ??
          "Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in server environment variables."
      });
    }

    await ensureCoreSeedData(conn.db);
    const superAdmins = await conn.db
      .collection("admin_users")
      .where("roleCode", "==", "SUPER_ADMIN")
      .limit(1)
      .get();

    return NextResponse.json({
      firebaseConfigured: true,
      schemaReady: true,
      bootstrapNeeded: superAdmins.empty,
      passcodeRequired: Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE ?? "").trim()),
      projectId: conn.projectId,
      databaseId: conn.databaseId
    });
  } catch (err) {
    return NextResponse.json({
      firebaseConfigured: false,
      schemaReady: false,
      bootstrapNeeded: false,
      passcodeRequired: Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE ?? "").trim()),
      message: err instanceof Error ? err.message : "Cloud Firestore health check failed"
    });
  }
}
