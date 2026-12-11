export interface GeoDivision {
  id: string;
  name: string;
  bn_name: string;
  url?: string;
}

export interface GeoDistrict {
  id: string;
  division_id?: string;
  name: string;
  bn_name: string;
  lat?: string;
  lon?: string;
  url?: string;
}

export interface GeoUpazila {
  id: string;
  district_id?: string;
  name: string;
  bn_name: string;
  url?: string;
}

export interface GeoUnion {
  id: string;
  upazila_id?: string;
  name: string;
  bn_name: string;
  url?: string;
}

interface BdApiResponse<T> {
  success?: boolean;
  data?: T[];
  message?: string;
  count?: number;
}

const DIRECT_GEO_BASE = "https://bdapis.pro.bd/geo/v2.0";
const PROXY_GEO_BASE = "/api/geo";

// In-memory client cache to eliminate redundant API requests per session
const geoCache = new Map<string, unknown[]>();

// Fallback divisions in case both proxy and upstream are unreachable
export const FALLBACK_DIVISIONS: GeoDivision[] = [
  { id: "1", name: "Chattagram", bn_name: "চট্টগ্রাম" },
  { id: "2", name: "Rajshahi", bn_name: "রাজশাহী" },
  { id: "3", name: "Khulna", bn_name: "খুলনা" },
  { id: "4", name: "Barisal", bn_name: "বরিশাল" },
  { id: "5", name: "Sylhet", bn_name: "সিলেট" },
  { id: "6", name: "Dhaka", bn_name: "ঢাকা" },
  { id: "7", name: "Rangpur", bn_name: "রংপুর" },
  { id: "8", name: "Mymensingh", bn_name: "ময়মনসিংহ" },
];

function extractArray<T>(payload: BdApiResponse<T> | T[]): T[] {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}

async function fetchGeoEndpoint<T>(endpoint: string): Promise<T[]> {
  if (geoCache.has(endpoint)) {
    return geoCache.get(endpoint) as T[];
  }

  // Prefer cached Next.js proxy route first, then fallback to direct bdapis.pro.bd
  const urls = [`${PROXY_GEO_BASE}/${endpoint}`, `${DIRECT_GEO_BASE}/${endpoint}`];
  let lastError: unknown = null;

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status} from ${url}`);
        continue;
      }
      const json: BdApiResponse<T> | T[] = await res.json();
      const items = extractArray<T>(json);
      if (items.length > 0 || (json as BdApiResponse<T>)?.success) {
        geoCache.set(endpoint, items);
        return items;
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to fetch geo endpoint: ${endpoint}`);
}

export async function getDivisions(): Promise<GeoDivision[]> {
  return fetchGeoEndpoint<GeoDivision>("divisions");
}

export async function getAllDistricts(): Promise<GeoDistrict[]> {
  return fetchGeoEndpoint<GeoDistrict>("districts");
}

export async function getDistrictsByDivision(
  divisionId: string
): Promise<GeoDistrict[]> {
  if (!divisionId) return [];
  return fetchGeoEndpoint<GeoDistrict>(`districts/${encodeURIComponent(divisionId)}`);
}

export async function getAllUpazilas(): Promise<GeoUpazila[]> {
  return fetchGeoEndpoint<GeoUpazila>("upazilas");
}

export async function getUpazilasByDistrict(
  districtId: string
): Promise<GeoUpazila[]> {
  if (!districtId) return [];
  return fetchGeoEndpoint<GeoUpazila>(`upazilas/${encodeURIComponent(districtId)}`);
}

export async function getUnionsByUpazila(
  upazilaId: string
): Promise<GeoUnion[]> {
  if (!upazilaId) return [];
  return fetchGeoEndpoint<GeoUnion>(`unions/${encodeURIComponent(upazilaId)}`);
}
