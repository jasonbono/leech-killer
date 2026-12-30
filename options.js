import { getSettings, toSite } from "./common.js";

const $ = (id) => document.getElementById(id);
const settings = await getSettings();
$("sites").value = settings.sites.join("\n");
$("seconds").value = settings.seconds;
$("away").value = settings.awayMinutes;

$("save").addEventListener("click", async () => {
  const lines = $("sites").value.split("\n").filter((l) => l.trim());
  const bad = lines.find((l) => !toSite(l));
  if (bad) return void ($("status").textContent = `"${bad.trim()}" isn't a site address.`);
  const seconds = Math.round(Number($("seconds").value));
  if (!(seconds >= 1 && seconds <= 600)) return void ($("status").textContent = "Pick 1 to 600 seconds.");
  const awayMinutes = Math.round(Number($("away").value));
  if (!(awayMinutes >= 0 && awayMinutes <= 600)) return void ($("status").textContent = "Pick 0 to 600 minutes.");

  const sites = [...new Set(lines.map(toSite))];
  // Chrome asks once per new site. It has to be allowed or the wait can't work there.
  const origins = sites.map((s) => `*://*.${s}/*`);
  if (origins.length && !(await chrome.permissions.request({ origins }))) {
    return void ($("status").textContent = "Not saved. Chrome needs your OK for the new site.");
  }
  await chrome.storage.local.set({ sites, seconds, awayMinutes });
  $("sites").value = sites.join("\n");
  $("status").textContent = "Saved.";
});
