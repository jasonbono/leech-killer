// Runs on listed sites. If you leave a tab open and come back much later,
// the countdown covers it again. The page stays underneath, so nothing is lost.
(() => {
  let hiddenAt = document.hidden ? Date.now() : null;
  let timer = null;
  let covered = false;

  const getSettings = () => chrome.storage.local.get({ sites: ["linkedin.com", "instagram.com"], seconds: 30, awayMinutes: 10 });

  async function check() {
    // After the extension is reloaded or removed, this old copy can't do anything.
    if (covered || hiddenAt === null || !chrome.runtime?.id) return;
    const since = hiddenAt;
    const { sites, seconds, awayMinutes } = await getSettings();
    const listed = sites.some((s) => location.hostname === s || location.hostname.endsWith("." + s));
    if (listed && awayMinutes > 0 && Date.now() - since >= awayMinutes * 60000) cover(seconds);
  }

  function cover(seconds) {
    if (covered) return;
    covered = true;
    // Without its pass, reloading the tab leads to the wait page, not around it.
    chrome.runtime.sendMessage({ type: "away" });

    const dialog = document.createElement("dialog");
    dialog.setAttribute("closedby", "none");
    dialog.style.cssText =
      "all: initial; position: fixed; inset: 0; width: 100vw; height: 100vh; display: grid; place-items: center;" +
      "color-scheme: light dark; background: Canvas; color: GrayText; font: 20px system-ui; z-index: 2147483647;";
    let left = seconds;
    dialog.textContent = left;
    document.documentElement.append(dialog);
    dialog.showModal();

    const countdown = setInterval(async () => {
      if (document.hidden) return;
      left -= 1;
      dialog.textContent = Math.max(left, 0);
      if (left > 0) return;
      clearInterval(countdown);
      if (chrome.runtime?.id) await chrome.runtime.sendMessage({ type: "waited", url: location.href });
      dialog.remove();
      covered = false;
      hiddenAt = document.hidden ? Date.now() : null;
    }, 1000);
  }

  document.addEventListener("visibilitychange", async () => {
    clearInterval(timer);
    if (document.hidden) {
      hiddenAt = Date.now();
      // Cover the page while it is out of sight, so it doesn't flash when you return.
      timer = setInterval(check, 15000);
    } else {
      await check();
      if (!document.hidden) hiddenAt = null;
    }
  });
  if (document.hidden) timer = setInterval(check, 15000);
})();
