/* Classic script for Firefox MV2 event pages. Registers omnibox listeners
 * synchronously so the event page wakes reliably, then lazily imports the
 * shared ES module command engine on first use. */
(function () {
  'use strict';
  const g = /** @type {any} */ (globalThis);
  var api = typeof g.browser !== 'undefined' ? g.browser : typeof g.chrome !== 'undefined' ? g.chrome : null;
  if (!api || !api.omnibox) return;
  globalThis.__betterStartBackgroundLoader = true;
  var corePromise = null;
  function loadCore() {
    if (!corePromise) corePromise = import('./background.js');
    return corePromise;
  }
  api.omnibox.onInputChanged.addListener(function (text, suggest) {
    loadCore()
      .then(function (core) {
        return core.handleInputChanged(text, suggest);
      })
      .catch(function () {
        suggest([]);
      });
  });
  api.omnibox.onInputEntered.addListener(function (text, disposition) {
    loadCore()
      .then(function (core) {
        return core.handleInputEntered(text, disposition);
      })
      .catch(function () {});
  });
})();
