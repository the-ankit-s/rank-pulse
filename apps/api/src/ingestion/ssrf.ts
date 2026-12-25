import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class SsrfBlockedError extends Error {
  readonly code: string;

  constructor(message: string, code = "SSRF_BLOCKED") {
    super(message);
    this.name = "SsrfBlockedError";
    this.code = code;
  }
}

export type DnsResolver = (hostname: string) => Promise<string[]>;

const defaultDnsResolver: DnsResolver = async (hostname) => {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((r) => r.address);
};

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return (
    (((parts[0] ?? 0) << 24) |
      ((parts[1] ?? 0) << 16) |
      ((parts[2] ?? 0) << 8) |
      (parts[3] ?? 0)) >>>
    0
  );
}

function inCidr4(ipInt: number, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipInt & mask) === (ipv4ToInt(base) & mask);
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const family = isIP(ip);
  if (family === 4) {
    const n = ipv4ToInt(ip);
    return (
      inCidr4(n, "0.0.0.0", 8) || // "this" network
      inCidr4(n, "10.0.0.0", 8) || // RFC 1918 private
      inCidr4(n, "100.64.0.0", 10) || // CGNAT
      inCidr4(n, "127.0.0.0", 8) || // loopback
      inCidr4(n, "169.254.0.0", 16) || // link-local / cloud metadata
      inCidr4(n, "172.16.0.0", 12) || // RFC 1918 private
      inCidr4(n, "192.0.0.0", 24) || // IETF protocol assignments
      inCidr4(n, "192.168.0.0", 16) || // RFC 1918 private
      inCidr4(n, "198.18.0.0", 15) || // benchmarking
      inCidr4(n, "224.0.0.0", 4) || // multicast
      inCidr4(n, "240.0.0.0", 4) // reserved
    );
  }

  if (family === 6) {
    // Strip zone ID if present
    const clean = ip.split("%")[0] ?? ip;
    if (clean === "::" || clean === "::1") return true;

    // IPv4-mapped IPv6 address (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (clean.startsWith("::ffff:")) {
      const rest = clean.slice("::ffff:".length);
      if (isIP(rest) === 4) return isBlockedIp(rest);
      const hexParts = rest.split(":");
      if (hexParts.length === 2) {
        const hi = Number.parseInt(hexParts[0] ?? "0", 16);
        const lo = Number.parseInt(hexParts[1] ?? "0", 16);
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isBlockedIp(ipv4);
      }
      return true;
    }

    // fc00::/7 (ULA private), fe80::/10 (link-local), ff00::/8 (multicast),
    // 64:ff9b::/96 (NAT64), 2001::/32 (Teredo), 2002::/16 (6to4)
    const groups = clean.split(":");
    const firstGroup = Number.parseInt(groups[0] || "0", 16);
    const secondGroup = Number.parseInt(groups[1] || "0", 16);
    if ((firstGroup & 0xfe00) === 0xfc00) return true;
    if ((firstGroup & 0xffc0) === 0xfe80) return true;
    if ((firstGroup & 0xff00) === 0xff00) return true;
    if (firstGroup === 0x0064 && secondGroup === 0xff9b) return true;
    if (firstGroup === 0x2001 && secondGroup === 0x0000) return true;
    if (firstGroup === 0x2002) return true;
    return false;
  }

  // Reject unparseable IP strings defensively
  return true;
}

export function isHostAllowed(
  hostname: string,
  allowedHosts: string[],
): boolean {
  const normalizedHost = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!normalizedHost) return false;

  for (const rawPattern of allowedHosts) {
    const pattern = rawPattern.trim().toLowerCase().replace(/\.$/, "");
    if (!pattern) continue;
    if (pattern.startsWith("*.")) {
      const suffix = pattern.slice(1); // includes leading dot, e.g. ".digialm.com"
      if (
        normalizedHost.endsWith(suffix) &&
        normalizedHost.length > suffix.length
      ) {
        return true;
      }
    } else if (normalizedHost === pattern) {
      return true;
    }
  }
  return false;
}

export interface ValidateOutboundUrlOptions {
  /** Dev-only exact loopback host:port list (e.g. ["localhost:4010"]). Must never be set in production. */
  devLoopbackHosts?: string[];
}

function isDevLoopbackAllowed(
  parsed: URL,
  devLoopbackHosts?: string[],
): boolean {
  if (!devLoopbackHosts || devLoopbackHosts.length === 0) return false;
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isLoopback =
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  if (!isLoopback) return false;
  const hostWithPort = parsed.host.toLowerCase();
  return devLoopbackHosts.some(
    (entry) => entry.trim().toLowerCase() === hostWithPort,
  );
}

export async function validateOutboundUrl(
  rawUrl: string,
  allowedHosts: string[],
  resolver: DnsResolver = defaultDnsResolver,
  options?: ValidateOutboundUrlOptions,
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError("Invalid URL", "INVALID_URL");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new SsrfBlockedError(
      `Disallowed URL protocol: ${parsed.protocol}`,
      "DISALLOWED_PROTOCOL",
    );
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError(
      "URLs with embedded credentials are not allowed",
      "CREDENTIALS_IN_URL",
    );
  }

  if (isDevLoopbackAllowed(parsed, options?.devLoopbackHosts)) {
    return parsed;
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new SsrfBlockedError("Loopback/local/internal hostnames are blocked");
  }

  if (parsed.port) {
    const allowedPort = parsed.protocol === "https:" ? "443" : "80";
    if (parsed.port !== allowedPort) {
      throw new SsrfBlockedError(
        `Non-standard port "${parsed.port}" is blocked for ${parsed.protocol}`,
        "DISALLOWED_PORT",
      );
    }
  }

  if (allowedHosts.length === 0 || !isHostAllowed(hostname, allowedHosts)) {
    throw new SsrfBlockedError(
      `Host "${hostname}" is not in allowed_hosts for this exam cycle`,
      "HOST_NOT_ALLOWED",
    );
  }

  if (isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new SsrfBlockedError(
        `IP address "${hostname}" is blocked`,
        "PRIVATE_IP_BLOCKED",
      );
    }
    return parsed;
  }

  const resolvedIps = await resolver(hostname);
  if (resolvedIps.length === 0) {
    throw new SsrfBlockedError(
      `Could not resolve host "${hostname}"`,
      "DNS_RESOLUTION_FAILED",
    );
  }

  for (const ip of resolvedIps) {
    if (isBlockedIp(ip)) {
      throw new SsrfBlockedError(
        `Host "${hostname}" resolved to blocked IP "${ip}"`,
        "PRIVATE_IP_BLOCKED",
      );
    }
  }

  return parsed;
}
