// Hides the News and Puzzle Games boxes beside the LinkedIn feed.
// LinkedIn scrambles its class names, so this looks for the box titles instead.
const TITLES = /^(linkedin news|(linkedin )?puzzle games|today.s (puzzles?|games?|puzzle games))$/i;
const MARK = "data-leech-hidden";

function hasTitle(root) {
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) if (TITLES.test(texts.currentNode.data.trim())) return true;
  return false;
}

// The card is the nearest rounded box around the title that is sidebar sized.
function findCard(el) {
  for (; el && el !== document.body && el.tagName !== "MAIN" && el.tagName !== "ASIDE"; el = el.parentElement) {
    const { width, height } = el.getBoundingClientRect();
    if (width > 600) return null;
    if (width >= 200 && height >= 80 && parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 4) return el;
  }
  return null;
}

function hideBoxes() {
  // LinkedIn may reuse a hidden box for something else.
  for (const el of document.querySelectorAll(`[${MARK}]`)) {
    if (!hasTitle(el)) {
      el.style.removeProperty("display");
      el.removeAttribute(MARK);
    }
  }
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const cards = [];
  while (texts.nextNode()) {
    const el = texts.currentNode.parentElement;
    if (!TITLES.test(texts.currentNode.data.trim()) || el.closest(`[${MARK}]`)) continue;
    const card = findCard(el);
    if (card) cards.push(card);
  }
  for (const card of cards) {
    card.setAttribute(MARK, "");
    card.style.setProperty("display", "none", "important");
  }
}

let queued = false;
new MutationObserver(() => {
  if (queued || !document.body) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    hideBoxes();
  });
}).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
