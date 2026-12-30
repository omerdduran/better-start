# Visual Test Font Fixtures

These font files are **test-only fixtures** used by `tests/visual/run.mjs` to
make deterministic headless screenshot rendering independent of host-installed
desktop fonts. They are not included in production packages and the application
does not load or bundle them at runtime.

The files are Latin/punctuation/UI-symbol subsets of local open-source fonts,
extracted with `fonttools pyftsubset` while preserving layout features, legacy
kerning and naming metadata needed to match the visual regression baselines:

- **Inter** 4.1 — `Inter-*.ttf` — SIL Open Font License 1.1 (`LICENSE-Inter.txt`)
- **JetBrains Mono** 2.304 — `JetBrainsMono-*.otf` — SIL Open Font License 1.1
  (`LICENSE-JetBrainsMono.txt`)
- **Liberation Sans / Serif / Mono** 2.1.5 — `Liberation*.ttf` — SIL Open Font
  License 1.1 with reserved font names (`LICENSE-Liberation.txt`)
- **Noto Color Emoji** 2.051 — `NotoColorEmoji-weather.ttf` — SIL Open Font
  License 1.1 (`LICENSE-NotoColorEmoji.txt`; subset of weather glyphs used by visual scenarios)

`run.mjs` generates a temporary fontconfig file pointing at this directory and
applies the same local font aliases/hinting settings used to capture the
committed snapshots.
