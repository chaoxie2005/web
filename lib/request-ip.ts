import { isIP } from "node:net";

const IP_HEADERS = ["cf-connecting-ip", "x-forwarded-for", "x-real-ip"] as const;

function normalizeIp(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;

  // [2001:db8::1]:443 -> 2001:db8::1
  if (value.startsWith("[")) {
    const closing = value.indexOf("]");
    if (closing === -1) return null;
    value = value.slice(1, closing);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(value)) {
    // 1.2.3.4:5678 -> 1.2.3.4
    value = value.slice(0, value.indexOf(":"));
  }

  // IPv6 zone id
  const zone = value.indexOf("%");
  if (zone !== -1) value = value.slice(0, zone);

  // ::ffff:1.2.3.4 -> 1.2.3.4
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(value);
  if (mapped) value = mapped[1];

  if (isIP(value) === 0) return null;
  return value.toLowerCase();
}

/** 按可信代理顺序读取客户端 IP；不读取请求体中的任何 IP 字段。 */
export function getClientIp(request: Request): string | null {
  for (const header of IP_HEADERS) {
    const raw = request.headers.get(header);
    if (!raw) continue;
    for (const part of raw.split(",")) {
      const ip = normalizeIp(part);
      if (ip) return ip;
    }
  }
  return null;
}

/** 公网 IP 才做属地解析；本机、内网、链路本地地址直接跳过。 */
export function isPublicIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || b === 0)) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19 || b === 51)) return false;
    if (a === 203 && b === 0) return false;
    if (a >= 224) return false;
    return true;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return false;
    if (/^fe[89ab]/.test(lower)) return false;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return false;
    return true;
  }
  return false;
}
