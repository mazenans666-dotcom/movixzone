/* MovixZone Ad Protection
 * Protects the MovixZone page itself from popup/new-tab behavior and
 * accidental ad/redirect elements created by first-party scripts.
 * It cannot remove advertisements inside cross-origin video-player iframes.
 */
(function () {
  "use strict";
  if (window.__MZ_AD_PROTECTION__) return;
  window.__MZ_AD_PROTECTION__ = true;

  var BLOCKED_HOST_HINTS = [
    "doubleclick", "googlesyndication", "googleadservices", "adservice",
    "popads", "popcash", "propellerads", "onclick", "adsterra",
    "exoclick", "trafficjunky"
  ];

  function isBlockedUrl(value) {
    try {
      var u = new URL(String(value || ""), location.href);
      if (u.origin === location.origin) return false;
      var s = (u.hostname + u.pathname).toLowerCase();
      return BLOCKED_HOST_HINTS.some(function (x) { return s.indexOf(x) !== -1; });
    } catch (e) { return false; }
  }

  /* Stop first-party code from opening ad/pop-under tabs. */
  var nativeOpen = window.open;
  window.open = function (url, target, features) {
    if (isBlockedUrl(url)) return null;
    return nativeOpen.call(window, url, target, features);
  };

  /* Keep suspicious external links on the current page from becoming popups. */
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (!isBlockedUrl(href)) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  /* Remove common ad containers accidentally injected into our own DOM. */
  function clean(root) {
    if (!root || !root.querySelectorAll) return;
    var nodes = root.querySelectorAll("[id*='ad' i], [class*='ad-' i], [class*='-ad' i], [class*='popup' i], [class*='popunder' i]");
    Array.prototype.forEach.call(nodes, function (n) {
      if (n.id === "mzToast" || n.closest(".player, .stage, .servers")) return;
      var text = ((n.id || "") + " " + (n.className || "")).toLowerCase();
      if (/advert|adsense|ad-container|ad-wrapper|popup|popunder/.test(text)) n.remove();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { clean(document.body); });
  } else clean(document.body);

  var observer = new MutationObserver(function (mutations) {
    mutations.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes || [], function (n) {
        if (n.nodeType === 1) clean(n);
      });
    });
  });
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
})();
