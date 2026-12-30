import { getSettings, matchSite } from "./common.js";

const WAIT_PAGE = chrome.runtime.getURL("wait.html");

// ---- The wait ----

// Chrome keeps these rules between restarts and applies them before anything loads.
async function updateRules() {
  const { sites } = await getSettings();
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [...old.map((r) => r.id), ...sites.map((_, i) => i + 1)],
    addRules: sites.map((site, i) => ({
      id: i + 1,
      priority: 1,
      action: { type: "redirect", redirect: { regexSubstitution: WAIT_PAGE + "#\\0" } },
      condition: {
        regexFilter: "^https?://.*",
        requestDomains: [site],
        // A link clicked inside the site (say, opened in a new tab) does not wait again.
        excludedInitiatorDomains: [site],
        requestMethods: ["get"],
        resourceTypes: ["main_frame"],
      },
    })),
  });
}

// A pass lets one tab use one site. It ends when the tab goes elsewhere or closes.
const passKey = (tabId) => "pass" + tabId;
const getPass = async (tabId) => (await chrome.storage.session.get(passKey(tabId)))[passKey(tabId)];

async function grantPass(tabId, site) {
  await chrome.storage.session.set({ [passKey(tabId)]: site });
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [tabId],
    addRules: [{
      id: tabId,
      priority: 2,
      action: { type: "allow" },
      condition: { tabIds: [tabId], requestDomains: [site], resourceTypes: ["main_frame"] },
    }],
  });
}

async function endPass(tabId) {
  await chrome.storage.session.remove(passKey(tabId));
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [tabId] });
}

chrome.tabs.onRemoved.addListener((tabId) => endPass(tabId));

// Chrome unloads tabs left alone for a long time and reloads them when you return.
chrome.tabs.onUpdated.addListener(async (tabId, { discarded }) => {
  if (discarded && (await getSettings()).awayMinutes > 0) await endPass(tabId);
});

// away.js covers a listed site again after you have been gone a while.
async function updateAwayScript() {
  const { sites } = await getSettings();
  await chrome.scripting.unregisterContentScripts();
  if (!sites.length) return;
  await chrome.scripting.registerContentScripts([{
    id: "away",
    js: ["away.js"],
    matches: sites.map((s) => `*://*.${s}/*`),
    runAt: "document_start",
  }]);
}

chrome.webNavigation.onCreatedNavigationTarget.addListener(async ({ sourceTabId, tabId, url }) => {
  const { sites } = await getSettings();
  const site = matchSite(url, sites);
  if (site && (await getPass(sourceTabId)) === site) await grantPass(tabId, site);
});

// The rules miss pages that don't come from the network: the back button,
// and sites that load from their own offline cache. Catch those here.
chrome.webNavigation.onCommitted.addListener(async ({ tabId, frameId, url, transitionType, documentLifecycle }) => {
  // Chrome may load a page in the background before you ask for it. That isn't a visit.
  if (frameId !== 0 || documentLifecycle === "prerender") return;
  const { sites } = await getSettings();
  const site = matchSite(url, sites);
  const pass = await getPass(tabId);
  if (pass && pass !== site) await endPass(tabId);
  if (site && pass !== site && transitionType !== "form_submit") {
    // A new tab opened from the site may still be receiving its pass.
    await new Promise((r) => setTimeout(r, 50));
    if ((await getPass(tabId)) !== site) {
      await chrome.tabs.update(tabId, { url: WAIT_PAGE + "#" + url }).catch(() => {});
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.tab) return;
  if (message.type === "away") return void endPass(sender.tab.id);
  if (message.type !== "waited") return;
  (async () => {
    const { sites } = await getSettings();
    const site = matchSite(message.url, sites);
    if (site) await grantPass(sender.tab.id, site);
    reply();
  })();
  return true;
});

// ---- Forgetting ----

// The name in an address: "linkedin" for linkedin.com, "bbc" for bbc.co.uk.
const siteName = (site) =>
  site.split(".").slice(0, -1).reduce((a, b) => (b.length > a.length ? b : a));

const SEARCH_ENGINE = /^(www\.)?(google\.[a-z.]+|bing\.com|duckduckgo\.com)$/;

// True for pages on a listed site, our own wait page, and searches for just the
// site's name ("linkedin"), which Chrome would otherwise offer to repeat.
function shouldForget(address, sites) {
  if (address.startsWith(WAIT_PAGE) || matchSite(address, sites)) return true;
  try {
    const { hostname, searchParams } = new URL(address);
    if (!SEARCH_ENGINE.test(hostname)) return false;
    const query = searchParams.get("q")?.trim().toLowerCase();
    return !!query && sites.some((s) => query === s || query === "www." + s || query === siteName(s));
  } catch {
    return false;
  }
}

async function sweepHistory() {
  const { sites } = await getSettings();
  const words = new Set(sites.flatMap((s) => [s, siteName(s)]));
  for (const text of words) {
    const items = await chrome.history.search({ text, startTime: 0, maxResults: 100000 });
    for (const { url } of items) {
      if (shouldForget(url, sites)) await chrome.history.deleteUrl({ url });
    }
  }
}

chrome.history.onVisited.addListener(async ({ url }) => {
  const { sites } = await getSettings();
  if (shouldForget(url, sites)) await chrome.history.deleteUrl({ url });
});

// Chrome also keeps its own list of addresses you picked in the address bar. It only
// drops one when that page leaves history, so a pick whose history is already gone
// stays forever. When one leads to the wait page, put it in history and delete it again.
chrome.webNavigation.onCommitted.addListener(async ({ frameId, url }) => {
  if (frameId !== 0 || !url.startsWith(WAIT_PAGE + "#")) return;
  const { sites } = await getSettings();
  const target = url.slice(WAIT_PAGE.length + 1);
  if (!matchSite(target, sites)) return;
  await chrome.history.addUrl({ url: target });
  await chrome.history.deleteUrl({ url: target });
});

// ---- Setup ----

// One at a time, so two quick changes can't trip over each other.
let queue = Promise.resolve();
const setUp = () => (queue = queue.then(runSetUp).catch(console.error));

async function runSetUp() {
  await updateRules();
  await updateAwayScript();
  // Catches anything missed, such as history synced from another computer.
  await chrome.alarms.create("sweep", { periodInMinutes: 30 });
  await sweepHistory();
}

chrome.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
  // Instagram was on the starting list in 0.2.0. Keep it for anyone updating from there.
  if (reason === "update" && previousVersion === "0.2.0") {
    const { sites } = await chrome.storage.local.get({ sites: ["linkedin.com", "instagram.com"] });
    await chrome.storage.local.set({ sites });
  }
  setUp();
  if (reason === "install") chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(setUp);
chrome.storage.local.onChanged.addListener(setUp);
chrome.alarms.onAlarm.addListener(sweepHistory);
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
