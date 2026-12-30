(function () {
  'use strict';
  var KEY = 'betterStart:appearance';
  var ATTRS = [
    'palette',
    'theme-mode',
    'style',
    'layout',
    'density',
    'motion',
    'align',
    'widgets-placement',
    'search-placement',
    'show-commands',
    'show-icons'
  ];
  var VAR_KEYS = [
    '--color-background',
    '--color-surface',
    '--color-elevated',
    '--color-text',
    '--color-text-subtle',
    '--color-muted',
    '--color-accent',
    '--color-accent-text',
    '--color-border',
    '--color-focus',
    '--color-error',
    '--color-success',
    '--color-warning',
    '--color-overlay',
    '--font-family',
    '--font-size',
    '--font-weight-normal',
    '--font-weight-bold',
    '--letter-spacing',
    '--border-radius',
    '--border-width',
    '--ui-space',
    '--icon-size',
    '--command-size',
    '--content-max-width',
    '--grid-columns',
    '--content-spacing',
    '--position-x',
    '--position-y',
    '--offset-x',
    '--offset-y',
    '--control-height',
    '--density-pad',
    '--transition-speed',
    '--animation-duration'
  ];
  function safeValue(value) {
    if (typeof value !== 'string') return false;
    return value.length < 500 && !/[;{}]|url\s*\(|expression\s*\(|javascript:/i.test(value);
  }
  function looksLikeColor(value) {
    return /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\))$/i.test(value);
  }
  var root = document.documentElement;
  var snapshot = null;
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) snapshot = JSON.parse(raw);
  } catch (e) {
    snapshot = null;
  }
  if (snapshot && typeof snapshot === 'object') {
    var attrs = snapshot.attributes || snapshot;
    ATTRS.forEach(function (name) {
      var value = attrs[name];
      if (typeof value === 'string' && /^[a-z0-9-]{1,48}$/i.test(value)) {
        root.setAttribute('data-' + name, value);
      }
    });
    if (typeof attrs.palette === 'string' && /^[a-z0-9-]{1,48}$/i.test(attrs.palette)) {
      root.setAttribute('data-theme', attrs.palette);
    }
    if (snapshot.cssVars && typeof snapshot.cssVars === 'object') {
      VAR_KEYS.forEach(function (name) {
        var value = snapshot.cssVars[name];
        if (!safeValue(value)) return;
        if (name.indexOf('--color-') === 0 && !looksLikeColor(value)) return;
        root.style.setProperty(name, value);
      });
    }
  } else {
    root.setAttribute('data-palette', 'better-start-light');
    root.setAttribute('data-theme-mode', 'system');
    root.setAttribute('data-style', 'native');
    root.setAttribute('data-layout', 'classic');
    root.setAttribute('data-density', 'comfortable');
  }
})();
