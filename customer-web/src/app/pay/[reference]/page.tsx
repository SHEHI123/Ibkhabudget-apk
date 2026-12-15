import React from "react";
import PayVesselCheckoutView from "@/components/PayVesselCheckoutView";

export const dynamic = "force-dynamic";

export default async function PayVesselHostedPage({
  params,
  searchParams
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { reference } = await params;
  const sp = await searchParams;
  return (
    <PayVesselCheckoutView
      reference={decodeURIComponent(reference)}
      token={typeof sp.token === "string" ? sp.token : ""}
    />
  );
}
