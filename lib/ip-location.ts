import IP2Region from "ip2region";

import { isPublicIp } from "@/lib/request-ip";

type RegionResult = {
  country?: string;
  province?: string;
  city?: string;
  isp?: string;
};

let lookup: IP2Region | null = null;
let lookupUnavailable = false;
const cache = new Map<string, string | null>();
const detailCache = new Map<string, string | null>();
const CACHE_LIMIT = 1000;

function getLookup(): IP2Region | null {
  if (lookup) return lookup;
  if (lookupUnavailable) return null;
  try {
    lookup = new IP2Region();
  } catch (error) {
    lookupUnavailable = true;
    console.error(
      "[ip-location] 初始化失败",
      error instanceof Error ? error.message : error,
    );
  }
  return lookup;
}

function normalizeRegion(result: RegionResult): string | null {
  const country = (result.country ?? "").trim();
  const province = (result.province ?? "").trim();
  const cleanCountry = country === "0" ? "" : country;
  const cleanProvince = province === "0" ? "" : province;
  if (!cleanCountry && !cleanProvince) return null;

  if (cleanCountry === "中国" || cleanCountry === "China") {
    if (!cleanProvince) return null;
    if (cleanProvince.includes("香港")) return "中国香港";
    if (cleanProvince.includes("澳门")) return "中国澳门";
    if (cleanProvince.includes("台湾")) return "中国台湾";
    return cleanProvince
      .replace(/特别行政区$/, "")
      .replace(/壮族自治区$/, "")
      .replace(/回族自治区$/, "")
      .replace(/维吾尔自治区$/, "")
      .replace(/自治区$/, "")
      .replace(/省$/, "")
      .replace(/市$/, "");
  }

  return cleanCountry || null;
}

function cleanPart(value?: string): string {
  const text = (value ?? "").trim();
  return text === "0" ? "" : text;
}

/** 详细地址：国家 + 省 + 市（ip2region 只能到市级，不含街道）。 */
function normalizeDetail(result: RegionResult): string | null {
  const country = cleanPart(result.country);
  const province = cleanPart(result.province);
  const city = cleanPart(result.city);
  const parts: string[] = [];
  if (country) parts.push(country);
  if (province && province !== country) parts.push(province);
  if (city && city !== province && city !== country) parts.push(city);
  return parts.length > 0 ? parts.join("") : null;
}

/** 完整归属地文本，用于 IP 审计表的 ip_text 字段。 */
export function resolveIpLocationDetail(ip: string | null): string | null {
  if (!ip || !isPublicIp(ip)) return null;
  if (detailCache.has(ip)) return detailCache.get(ip) ?? null;

  const db = getLookup();
  if (!db) return null;

  let location: string | null = null;
  try {
    const result = db.search(ip) as RegionResult | null;
    location = result ? normalizeDetail(result) : null;
  } catch (error) {
    console.error(
      "[ip-location] 详细地址查询失败",
      error instanceof Error ? error.message : error,
    );
  }

  if (detailCache.size >= CACHE_LIMIT) detailCache.clear();
  detailCache.set(ip, location);
  return location;
}

export function resolveIpLocation(ip: string | null): string | null {
  if (!ip || !isPublicIp(ip)) return null;
  if (cache.has(ip)) return cache.get(ip) ?? null;

  const db = getLookup();
  if (!db) return null;

  let location: string | null = null;
  try {
    const result = db.search(ip) as RegionResult | null;
    location = result ? normalizeRegion(result) : null;
  } catch (error) {
    console.error(
      "[ip-location] 查询失败",
      error instanceof Error ? error.message : error,
    );
  }

  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(ip, location);
  return location;
}
