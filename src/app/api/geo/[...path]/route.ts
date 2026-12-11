import { NextRequest, NextResponse } from "next/server";

const BDAPIS_BASE_URL = "https://bdapis.pro.bd/geo/v2.0";

// Allow only valid bdapis.pro.bd geo v2.0 paths
const ALLOWED_PATH_REGEX =
  /^(divisions|districts(\/\d+)?|upazilas(\/\d+)?|unions\/\d+)$/;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const joinedPath = (path || []).join("/");

  if (!ALLOWED_PATH_REGEX.test(joinedPath)) {
    return NextResponse.json(
      { success: false, message: "Invalid geo endpoint path" },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(`${BDAPIS_BASE_URL}/${joinedPath}`, {
      headers: {
        Accept: "application/json",
      },
      // Cache geo administrative data for 24 hours to avoid rate limits and ensure fast responses
      next: { revalidate: 86400 },
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          success: false,
          message: `Upstream geo API returned status ${response.status}`,
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    console.error("Failed to fetch from bdapis.pro.bd:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch Bangladesh location data" },
      { status: 502 }
    );
  }
}
