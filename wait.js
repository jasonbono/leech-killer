import { getSettings, matchSite } from "./common.js";

const url = location.hash.slice(1);
const { sites, seconds } = await getSettings();
const el = document.getElementById("left");

if (!matchSite(url, sites)) {
  el.textContent = "Nothing to wait for.";
} else {
  let left = seconds;
  el.textContent = left;
  const timer = setInterval(async () => {
    // Only counts while you are looking at it, so it can't load behind your back.
    if (document.hidden) return;
    left -= 1;
    el.textContent = Math.max(left, 0);
    if (left > 0) return;
    clearInterval(timer);
    await chrome.runtime.sendMessage({ type: "waited", url });
    location.replace(url);
  }, 1000);
}
