import { describe, expect, it } from "bun:test";
import { fetchResponseSheetSafely } from "../fetch/fetcher";
import {
  isBlockedIp,
  isHostAllowed,
  SsrfBlockedError,
  validateOutboundUrl,
} from "../fetch/ssrf";

const publicDns = async () => ["93.184.216.34"];

describe("SSRF guard and safe ofetch fetcher", () => {
  it("blocks private, loopback, link-local, metadata, and IPv4-mapped IPv6 addresses", () => {
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("10.0.0.5")).toBe(true);
    expect(isBlockedIp("172.16.10.2")).toBe(true);
    expect(isBlockedIp("192.168.1.1")).toBe(true);
    expect(isBlockedIp("169.254.169.254")).toBe(true);
    expect(isBlockedIp("100.64.0.1")).toBe(true);
    expect(isBlockedIp("::1")).toBe(true);
    expect(isBlockedIp("fe80::1")).toBe(true);
    expect(isBlockedIp("fc00::1")).toBe(true);
    expect(isBlockedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isBlockedIp("93.184.216.34")).toBe(false);
    expect(isBlockedIp("8.8.8.8")).toBe(false);
  });

  it("enforces strict allowed_hosts and blocks subdomain spoofing", () => {
    const hosts = ["ssc.digialm.com", "*.cdn.gov.in"];
    expect(isHostAllowed("ssc.digialm.com", hosts)).toBe(true);
    expect(isHostAllowed("static.cdn.gov.in", hosts)).toBe(true);
    expect(isHostAllowed("evil-ssc.digialm.com", hosts)).toBe(false);
    expect(isHostAllowed("ssc.digialm.com.evil.com", hosts)).toBe(false);
    expect(isHostAllowed("cdn.gov.in", hosts)).toBe(false);
  });

  it("blocks disallowed protocols, credentials, localhost, and DNS rebinding to private IP", async () => {
    await expect(
      validateOutboundUrl("file:///etc/passwd", ["ssc.digialm.com"], publicDns),
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      validateOutboundUrl(
        "https://user:pass@ssc.digialm.com/sheet.html",
        ["ssc.digialm.com"],
        publicDns,
      ),
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      validateOutboundUrl(
        "http://localhost:3001/health",
        ["localhost"],
        publicDns,
      ),
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      validateOutboundUrl(
        "https://ssc.digialm.com/sheet.html",
        ["ssc.digialm.com"],
        async () => ["169.254.169.254"],
      ),
    ).rejects.toThrow(SsrfBlockedError);
  });

  it("re-validates redirects and blocks hops to disallowed hosts", async () => {
    const mockFetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://evil.example.com/secret" },
      })) as unknown as typeof globalThis.fetch;

    await expect(
      fetchResponseSheetSafely({
        url: "https://ssc.digialm.com/sheet.html",
        allowedHosts: ["ssc.digialm.com"],
        dnsResolver: publicDns,
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow(SsrfBlockedError);
  });

  it("enforces 2 MB response body cap and strips non-allowlisted headers", async () => {
    let seenAuthHeader: string | null = null;
    const okFetch = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const h = new Headers(init?.headers);
      seenAuthHeader = h.get("authorization");
      return new Response("<html><body>ok</body></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }) as unknown as typeof globalThis.fetch;

    const result = await fetchResponseSheetSafely({
      url: "https://ssc.digialm.com/sheet.html",
      allowedHosts: ["ssc.digialm.com"],
      headers: {
        authorization: "Bearer should-be-stripped",
        "user-agent": "RankMitraFetcher/1.0",
      },
      dnsResolver: publicDns,
      fetchImpl: okFetch,
    });
    expect(seenAuthHeader).toBeNull();
    expect(result.html).toContain("ok");

    const oversizedFetch = (async () =>
      new Response("a".repeat(2 * 1024 * 1024 + 10), {
        status: 200,
        headers: { "content-type": "text/html" },
      })) as unknown as typeof globalThis.fetch;

    await expect(
      fetchResponseSheetSafely({
        url: "https://ssc.digialm.com/big.html",
        allowedHosts: ["ssc.digialm.com"],
        dnsResolver: publicDns,
        fetchImpl: oversizedFetch,
      }),
    ).rejects.toThrow(SsrfBlockedError);
  });

  it("blocks IPv6 NAT64/Teredo/6to4, HTTPS->HTTP downgrades, and scopes devLoopbackHosts to exact host:port", async () => {
    expect(isBlockedIp("64:ff9b::127.0.0.1")).toBe(true);
    expect(isBlockedIp("2001:0000:4136:e378:8000:63bf:3fff:fdd2")).toBe(true);
    expect(isBlockedIp("2002:7f00:0001::1")).toBe(true);

    const downgradeFetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://ssc.digialm.com/sheet.html" },
      })) as unknown as typeof globalThis.fetch;

    await expect(
      fetchResponseSheetSafely({
        url: "https://ssc.digialm.com/sheet.html",
        allowedHosts: ["ssc.digialm.com"],
        dnsResolver: publicDns,
        fetchImpl: downgradeFetch,
      }),
    ).rejects.toThrow(SsrfBlockedError);

    const allowedLocal = await validateOutboundUrl(
      "http://localhost:4010/ViewCandResponse.aspx?enckey=abc",
      ["ssc.digialm.com"],
      publicDns,
      { devLoopbackHosts: ["localhost:4010"] },
    );
    expect(allowedLocal.host).toBe("localhost:4010");

    await expect(
      validateOutboundUrl(
        "http://localhost:3001/health",
        ["ssc.digialm.com"],
        publicDns,
        { devLoopbackHosts: ["localhost:4010"] },
      ),
    ).rejects.toThrow(SsrfBlockedError);

    await expect(
      validateOutboundUrl(
        "http://169.254.169.254/latest/meta-data/",
        ["ssc.digialm.com"],
        publicDns,
        { devLoopbackHosts: ["localhost:4010", "169.254.169.254:80"] },
      ),
    ).rejects.toThrow(SsrfBlockedError);
  });
});
