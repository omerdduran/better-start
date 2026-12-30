# Permission Matrix

Better Start requests the smallest permission set that supports the feature.
No host permissions, content scripts, webRequest, history or background
persistent activity are used. Extension builds add the `search` permission so
ordinary general web searches use the browser's configured default search
provider through the Chrome/Firefox Search API instead of an independently
configured provider.

| Permission  | Platform                | Required / Optional               | Feature                                                                     | Why it is needed                                                                                     | Behavior when unavailable / denied                                                                                                                      |
| ----------- | ----------------------- | --------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`   | Chrome, Firefox         | Required                          | Preferences, commands, workspaces, local notes/tasks, local assets metadata | Persist configuration and local-only data                                                            | Extension cannot function normally; app falls back to validated defaults and shows an error notice                                                      |
| `search`    | Chrome, Firefox         | Required                          | General web queries entered in the palette/omnibox                          | Open general search results with the browser's configured default search provider via the Search API | Search action reports an explicit failure; no fallback to a different provider is attempted                                                             |
| `tabs`      | Chrome, Firefox desktop | Optional (`optional_permissions`) | Open-tab search (`@` palette mode) and activating a chosen tab              | Chrome/Firefox only expose tab titles/URLs with this permission                                      | Search feature stays off; palette explains the permission and shows an Enable button; denial/revocation keeps the feature off and is handled gracefully |
| `bookmarks` | Chrome, Firefox desktop | Optional (`optional_permissions`) | Read-only bookmark search (`#` palette mode)                                | Read bookmark titles/URLs                                                                            | Feature stays off with explanation; no bookmark writes are ever performed                                                                               |

Notes:

- `search` does not grant access to websites, history or tabs; it invokes the browser's own default search provider. Site-specific commands, bangs, URLs and nested commands remain explicit local command resolutions and are not routed through the general search provider.
- Firefox 140+ data collection consent is requested separately for optional `locationInfo` / `searchTerms` before weather or location autocomplete transmits data; the manifest declares `required: ["none"]` and optional `locationInfo`, `searchTerms`. Declining leaves those features off.
- Core new-tab focus hand-off uses tabs methods (`tabs.getCurrent`,
  `tabs.create`, `tabs.remove`) that do not require the `tabs` permission.
  No tab URLs/titles are read for the focus feature.
- Omnibox integration is declared with `"omnibox": { "keyword": "bs" }`; it
  does not grant data access and runs the same local parser when invoked.
- The standalone build has no permission APIs; tab/bookmark search are reported
  as unavailable (not silently empty).
- Firefox temporary add-ons can fail sync storage access; configuration stays
  local with an explicit status/warning.
- Firefox for Android does not support `permissions.request`; optional search
  features cannot be enabled there (the request fails gracefully).

## Manifest comparison

| Manifest field                | Chrome (`manifests/chrome.json`)                                                                                                                                                                      | Firefox (`manifests/firefox.json`)                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `manifest_version`            | 3                                                                                                                                                                                                     | 2                                                   |
| `permissions`                 | `["storage", "search"]`                                                                                                                                                                               | `["storage", "search"]`                             |
| `optional_permissions`        | `["tabs", "bookmarks"]`                                                                                                                                                                               | `["tabs", "bookmarks"]`                             |
| `host_permissions`            | none                                                                                                                                                                                                  | none                                                |
| `background`                  | module service worker `background.js`                                                                                                                                                                 | non-persistent event page `background-loader.js`    |
| `chrome_url_overrides.newtab` | `newtab.html`                                                                                                                                                                                         | `newtab.html`                                       |
| `omnibox.keyword`             | `bs`                                                                                                                                                                                                  | `bs`                                                |
| `content_security_policy`     | strict MV3 object (`script-src 'self'`, `object-src 'none'`, `style-src 'self' 'unsafe-inline'` for Shadow DOM style elements, img/media self+blob/data, connect-src only the two optional providers) | same directives in MV2 string form                  |
| Extension id                  | generated by Chrome                                                                                                                                                                                   | existing `better-startpage@omerduran.dev` preserved |

## Optional network endpoints

`connect-src` allows only `https://wttr.in` and
`https://geocoding-api.open-meteo.com`. Both are used only after explicit
opt-in as documented in [PRIVACY.md](../PRIVACY.md). There are no host
permissions.
