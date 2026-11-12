import { NextRequest, NextResponse } from "next/server";
import {
  clearClinicalCookies,
  isTrustedClinicalSameOrigin,
  noStoreClinical,
  readClinicalCookies,
  refreshCarePointClinical,
  revokeCarePointClinicalSession,
} from "@/lib/clinical-auth";

export async function POST(request: NextRequest) {
  if (!isTrustedClinicalSameOrigin(request)) {
    return noStoreClinical(NextResponse.json({ message: "Cross-origin logout requests are not allowed." }, { status: 403 }));
  }

  const { accessToken, refreshToken, sessionId } = readClinicalCookies(request);
  let serverRevocationConfirmed = !(accessToken || refreshToken || sessionId);
  if (!serverRevocationConfirmed && accessToken && sessionId) {
    try {
      await revokeCarePointClinicalSession(accessToken, sessionId);
      serverRevocationConfirmed = true;
    } catch {
      // Expired access credentials may still have a live refresh credential.
    }
  }

  if (!serverRevocationConfirmed && refreshToken) {
    try {
      const rotated = await refreshCarePointClinical(refreshToken);
      await revokeCarePointClinicalSession(rotated.tokens.accessToken, rotated.tokens.sessionId);
      serverRevocationConfirmed = true;
    } catch {
      // Do not silently misreport a backend failure as server-side logout.
    }
  }

  // Browser credentials are cleared even when remote revocation is uncertain.
  // Only confirmed revocation (or an absent session) is reported as successful.
  const response = NextResponse.json(
    serverRevocationConfirmed
      ? { authenticated: false, serverRevocationConfirmed: true }
      : {
          authenticated: false,
          serverRevocationConfirmed: false,
          message: "Local sign-out attempted; server session revocation could not be confirmed.",
        },
    { status: serverRevocationConfirmed ? 200 : 503 },
  );
  clearClinicalCookies(response);
  return noStoreClinical(response);
}
