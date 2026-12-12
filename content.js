(function () {
  "use strict";

  const DEBUG = false;
  const ROW_BOUNDARY_SELECTORS = [
    "ytd-video-renderer",
    "ytd-rich-item-renderer",
    "ytd-playlist-video-renderer",
    "ytd-compact-video-renderer",
    "ytd-media-item",
    "yt-lockup-view-model",
    "ytd-lockup-view-model",
    "#content",
  ];
  const MENU_ITEM_SELECTORS = [
    "ytd-menu-service-item-renderer",
    "tp-yt-paper-item",
    "ytd-menu-navigation-item-renderer",
    "[role='menuitem']",
  ];
  const REMOVE_ITEM_TEXT = /(elimin|suprimeix|esborra|remove|delete).*(historial|history|visualitz)/i;
  const OVERFLOW_SELECTORS = [
    "button[aria-label]",
    "tp-yt-paper-icon-button[aria-label]",
    "yt-icon-button[aria-label]",
    "[role='button'][aria-label]",
    "[aria-label]",
  ];
  const OVERFLOW_LABEL = /men[uú]|accions|acciones|actions|opcions|opciones|options/i;
  const IGNORE_SELECTORS = ["#masthead", "ytd-masthead", "#guide", "tp-yt-app-drawer", "#miniplayer"];
  const HANDLED_ATTR = "data-yhr-handled";
  const HANDLED_FOR_ATTR = "data-yhr-for";
  const HIDDEN_ATTR = "data-yhr-hidden";
  const MENU_TIMEOUT_MS = 1000;
  const MENU_POLL_MS = 50;
  const CLOSE_CHECK_MS = 400;
  const DEBOUNCE_MS = 150;
  const SCROLL_GUARD_MS = 1500;
  const SELECTOR_VERSION = "5";

  const debug = new URLSearchParams(location.search).has("yhr-debug");
  const log = debug ? (...args) => console.debug("[yhr]", ...args) : () => {};

  function isHistoryPage() {
    return location.pathname === "/feed/history";
  }

  function accessibleLabel(element) {
    const label = element.getAttribute("aria-label") || element.title || "";
    if (label) return label.toLowerCase();
    const tooltip = element.querySelector("[title]");
    return tooltip ? (tooltip.getAttribute("title") || "").toLowerCase() : "";
  }

  function clickableAncestorOrSelf(element) {
    return element.closest("[role='button'], button, tp-yt-paper-icon-button, yt-icon-button") || element;
  }

  function isIgnored(element) {
    return IGNORE_SELECTORS.some((selector) => element.closest(selector));
  }

  function findOverflowButtons() {
    const found = new Set();
    for (const selector of OVERFLOW_SELECTORS) {
      document.querySelectorAll(selector).forEach((element) => {
        if (!isIgnored(element) && OVERFLOW_LABEL.test(accessibleLabel(element))) {
          found.add(clickableAncestorOrSelf(element));
        }
      });
    }
    return Array.from(found);
  }

  function findRow(overflow) {
    for (const selector of ROW_BOUNDARY_SELECTORS) {
      const row = overflow.closest(selector);
      if (row) return row;
    }
    return overflow.parentElement || overflow;
  }

  function isVisible(element) {
    if (!element || element.closest("[hidden], [aria-hidden='true']")) return false;
    const style = element.ownerDocument.defaultView.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  function findRemoveItem(requireVisible) {
    const items = Array.from(document.querySelectorAll(MENU_ITEM_SELECTORS.join(",")));
    return (
      items.find(
        (item) =>
          (!requireVisible || isVisible(item)) &&
          REMOVE_ITEM_TEXT.test((item.innerText || item.textContent || "").trim())
      ) || null
    );
  }

  function getRemoveMenuItem() {
    return findRemoveItem(true);
  }

  function menuIsOpen(item) {
    const container = item.parentElement;
    if (!container) return false;
    if (typeof container.checkVisibility === "function") return container.checkVisibility();
    return container.getClientRects().length > 0;
  }

  function getHiddenOpenItem() {
    return Array.from(document.querySelectorAll(`[${HIDDEN_ATTR}="true"]`)).find(menuIsOpen) || null;
  }

  function pruneHiddenItems() {
    document.querySelectorAll(`[${HIDDEN_ATTR}="true"]`).forEach((item) => {
      if (!menuIsOpen(item)) item.removeAttribute(HIDDEN_ATTR);
    });
  }

  function buttonKey(overflow, row) {
    const link = row.querySelector("a[href]");
    const videoId = link ? new URL(link.href, location.href).searchParams.get("v") : null;
    return (
      (overflow.getAttribute("aria-label") || overflow.title || "") +
      "|" +
      (videoId || overflow.outerHTML.length) +
      "|" +
      SELECTOR_VERSION
    );
  }

  let scrollGuardUntil = 0;
  let scrollGuardY = 0;
  let scrollUserIntent = false;

  function markUserIntent() {
    scrollUserIntent = true;
  }

  function guardScroll() {
    scrollGuardY = window.scrollY;
    scrollGuardUntil = Date.now() + SCROLL_GUARD_MS;
    scrollUserIntent = false;
    window.addEventListener("wheel", markUserIntent, { passive: true, once: true });
    window.addEventListener("touchmove", markUserIntent, { passive: true, once: true });
    window.addEventListener("keydown", markUserIntent, { once: true });
    requestAnimationFrame(enforceScroll);
  }

  function enforceScroll() {
    if (Date.now() > scrollGuardUntil || scrollUserIntent) return;
    if (Math.abs(window.scrollY - scrollGuardY) > 1) {
      window.scrollTo(0, scrollGuardY);
    }
    requestAnimationFrame(enforceScroll);
  }

  function makeIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
      "d",
      "M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9zm3 2v8h2v-8H9zm4 0v8h2v-8h-2z"
    );
    svg.appendChild(path);
    return svg;
  }

  function injectButton(row, overflow) {
    if (row.querySelector(".yhr-remove-btn")) return;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "yhr-remove-btn";
    button.setAttribute("aria-label", "Remove from watch history");
    button.title = "Remove from watch history";
    button.appendChild(makeIcon());

    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const currentOverflow = findOverflowIn(row) || overflow;
      openMenuAndRemove(row, currentOverflow);
    });

    overflow.insertAdjacentElement("afterend", button);
  }

  function findOverflowIn(row) {
    return findOverflowButtons().find((overflow) => row.contains(overflow)) || null;
  }

  function hideMenuItem(menuItem) {
    if (menuItem) menuItem.setAttribute(HIDDEN_ATTR, "true");
  }

  function clickMenuItem(item) {
    const target = item.querySelector("a, button, tp-yt-paper-item") || item;
    target.click();
  }

  function waitForRemoveItem(timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        const item = getRemoveMenuItem();
        if (item) {
          hideMenuItem(item);
          resolve(item);
        } else if (Date.now() - started < timeoutMs) {
          setTimeout(tick, MENU_POLL_MS);
        } else {
          resolve(null);
        }
      };
      tick();
    });
  }

  async function openMenuAndRemove(row, overflow) {
    try {
      log("overflow clicked for row", row);
      guardScroll();
      let item = getHiddenOpenItem() || getRemoveMenuItem();
      if (!item) {
        overflow.click();
        item = await waitForRemoveItem(MENU_TIMEOUT_MS);
      }
      if (!item) {
        log("remove item not found for row");
        return;
      }
      hideMenuItem(item);
      clickMenuItem(item);
      setTimeout(() => {
        if (item.isConnected && menuIsOpen(item)) {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
        }
      }, CLOSE_CHECK_MS);
      log("removed row", row);
    } catch (error) {
      log("openMenuAndRemove failed", error);
    }
  }

  function processOverflow(overflow) {
    try {
      const row = findRow(overflow);
      const key = buttonKey(overflow, row);
      if (row.getAttribute(HANDLED_ATTR) === "true" && row.getAttribute(HANDLED_FOR_ATTR) === key) {
        return;
      }

      row.querySelector(".yhr-remove-btn")?.remove();
      injectButton(row, overflow);
      row.setAttribute(HANDLED_ATTR, "true");
      row.setAttribute(HANDLED_FOR_ATTR, key);
      log("processed row", key);
    } catch (error) {
      log("processOverflow failed", error);
    }
  }

  function hideMovedItems() {
    try {
      document.querySelectorAll(MENU_ITEM_SELECTORS.join(",")).forEach((item) => {
        if (
          !item.hasAttribute(HIDDEN_ATTR) &&
          isVisible(item) &&
          REMOVE_ITEM_TEXT.test((item.innerText || item.textContent || "").trim())
        ) {
          hideMenuItem(item);
        }
      });
    } catch (error) {
      log("hideMovedItems failed", error);
    }
  }

  function processAll() {
    if (!isHistoryPage()) {
      log("not on history page:", location.pathname);
      return;
    }
    try {
      const overflows = findOverflowButtons();
      const buttons = document.querySelectorAll(".yhr-remove-btn").length;
      log("overflow buttons:", overflows.length, "injected buttons:", buttons);
      if (debug && !overflows.length) {
        log(
          "candidate labels:",
          Array.from(document.querySelectorAll("[aria-label]"))
            .slice(0, 40)
            .map((el) => el.tagName + ":" + el.getAttribute("aria-label"))
        );
      }
      overflows.forEach(processOverflow);
      hideMovedItems();
      pruneHiddenItems();
    } catch (error) {
      log("processAll failed", error);
    }
  }

  let debounceTimer = null;
  function scheduleProcess() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      processAll();
    }, DEBOUNCE_MS);
  }

  function start() {
    const observer = new MutationObserver(scheduleProcess);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "aria-hidden", "aria-expanded"],
    });
    scheduleProcess();
  }

  if (document.body) {
    start();
  } else {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  }
})();
