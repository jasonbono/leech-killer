export const DEFAULTS = { sites: ["linkedin.com", "instagram.com"], seconds: 30, awayMinutes: 10 };

export const getSettings = () => chrome.storage.local.get(DEFAULTS);

// "https://www.linkedin.com/feed" -> "linkedin.com". Returns null if it isn't a site.
export function toSite(text) {
  text = text.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text);
    const host = url.hostname.replace(/^www\./, "");
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

// The listed site a web address belongs to, subdomains included.
export function matchSite(address, sites) {
  try {
    const { protocol, hostname } = new URL(address);
    if (protocol !== "http:" && protocol !== "https:") return undefined;
    return sites.find((s) => hostname === s || hostname.endsWith("." + s));
  } catch {
    return undefined;
  }
}
