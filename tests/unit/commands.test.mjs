import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, BUILTIN_COMMANDS } from '../../src/core/defaults.js';
import { createRegistry, getBuiltinCommand, toStoredCommand } from '../../src/core/commands/registry.js';
import {
  buildPathUrl,
  getSuggestions,
  resolveBang,
  resolveNavigation,
  resolveQuery,
  tokenizeArguments,
  getSearchEngine
} from '../../src/core/commands/parser.js';
import { fuzzyMatch, scoreCommand, searchCommands, searchItems } from '../../src/core/fuzzy.js';
import { deepClone } from '../../src/core/utils.js';

function configWithCustom(custom = {}) {
  const config = deepClone(DEFAULT_CONFIG);
  config.commands.custom = custom;
  return config;
}

function resolve(raw, config = DEFAULT_CONFIG) {
  const registry = createRegistry(config);
  return resolveQuery(raw, { config, registry });
}

test('built-ins are immutable and registry never mutates shared defaults', () => {
  const builtin = getBuiltinCommand('g');
  assert.equal(Object.isFrozen(builtin), true);
  assert.throws(() => {
    // @ts-ignore intentional mutation attempt
    builtin.name = 'Changed';
  });
  const before = JSON.stringify(BUILTIN_COMMANDS);
  const config = configWithCustom({ g: { name: 'My GitHub', url: 'https://github.com/me' } });
  const reg = createRegistry(config);
  assert.equal(reg.getExact('g').name, 'My GitHub');
  const fresh = createRegistry(DEFAULT_CONFIG);
  assert.equal(fresh.getExact('g').name, 'GitHub');
  assert.equal(JSON.stringify(BUILTIN_COMMANDS), before);
});

test('existing command behavior is preserved', () => {
  assert.equal(resolve('g').url, 'https://github.com');
  assert.equal(resolve('g/omerdduran').url, 'https://github.com/omerdduran');
  assert.equal(resolve('g/omerdduran/better-start').url, 'https://github.com/omerdduran/better-start');
  assert.equal(resolve('r linux').url, 'https://reddit.com/search/?q=linux');
  assert.equal(resolve('t hello').url, 'https://www.deepl.com/translator#en/tr/hello');
  assert.equal(resolve('t-de hello').url, 'https://www.deepl.com/translator#en/de/hello');
  assert.equal(resolve('t-fr hello').url, 'https://www.deepl.com/translator#en/fr/hello');
  assert.equal(resolve('0 3000').url, 'https://localhost:3000');
  assert.equal(resolve('0 3000').type, 'localhost');
  assert.equal(resolve('0').url, 'https://localhost');
  assert.equal(resolve('0 99999').type, 'error');
  assert.equal(resolve('0 abc').type, 'error');
  assert.equal(resolve('google privacy').url, 'https://www.google.com/search?q=privacy');
  assert.equal(resolve('a hello world').url, 'https://chatgpt.com/?q=hello%20world');
  assert.equal(resolve('gh').url, 'https://github.com');
  assert.equal(resolve('gh/user/repo').url, 'https://github.com/user/repo');
  assert.equal(resolve('g.i').url, 'https://github.com/issues');
});

test('URL detection and unsafe scheme handling', () => {
  assert.equal(resolve('github.com/foo').type, 'url');
  assert.equal(resolve('github.com/foo').url, 'https://github.com/foo');
  assert.equal(resolve('https://example.com/path?q=1').url, 'https://example.com/path?q=1');
  assert.equal(resolve('localhost:3000').url, 'https://localhost:3000');
  assert.equal(resolve('127.0.0.1:8080').url, 'https://127.0.0.1:8080');
  // javascript: is never treated as a URL; falls back to search
  const js = resolve('javascript:alert(1)');
  assert.equal(js.type, 'search');
  assert.ok(js.url.startsWith('https://duckduckgo.com/?q='));
  assert.ok(js.url.includes('javascript%3Aalert(1)'));
  // Domain-like input wins over nested command keys
  const config = configWithCustom({ 'g.io': { url: 'https://internal.example', name: 'Internal' } });
  assert.equal(resolve('g.io', config).type, 'url');
  assert.equal(resolve('g.i', config).type, 'command');
});

test('aliases, search templates, encoding, unicode and Turkish characters', () => {
  const config = configWithCustom({
    gh: { url: 'https://example.com', aliases: ['home'] }
  });
  const reg = createRegistry(config);
  assert.equal(reg.get('home').key, 'gh');
  assert.equal(resolve('home', config).url, 'https://example.com');
  assert.equal(resolve('home/path', config).url, 'https://example.com/path');

  assert.equal(resolve('t "hello world"').url, 'https://www.deepl.com/translator#en/tr/hello%20world');
  assert.equal(resolve('t merhaba dünya').url, 'https://www.deepl.com/translator#en/tr/merhaba%20d%C3%BCnya');
  assert.equal(resolve('g/ömer/dünya').url, 'https://github.com/%C3%B6mer/d%C3%BCnya');
  assert.equal(resolve('g/already%20encoded').url, 'https://github.com/already%20encoded');
  assert.equal(resolve('g/path?tab=repos#top').url, 'https://github.com/path?tab=repos#top');
  assert.equal(buildPathUrl('https://example.com/base', 'a b?x=1'), 'https://example.com/a%20b?x=1');
  assert.equal(tokenizeArguments(`"two words" 'single quoted' plain "escaped \\"quote\\""`).length, 4);
  assert.deepEqual(tokenizeArguments(`"merhaba dünya" ikinci`), ['merhaba dünya', 'ikinci']);
});

test('parameterized commands support multiple args, quotes, optional params and missing feedback', () => {
  const config = configWithCustom({
    repo: { name: 'Repo', url: 'https://github.com/{1}/{2}' },
    issue: { name: 'Issue', url: 'https://github.com/{1}/{2}/issues/{3?}', searchTemplate: '/{1}/{2}/issues/{3?}' }
  });
  const r = resolve('repo omerdduran better-start', config);
  assert.equal(r.type, 'parameters');
  assert.equal(r.url, 'https://github.com/omerdduran/better-start');
  const missing = resolve('repo omerdduran', config);
  assert.equal(missing.type, 'error');
  assert.equal(missing.code, 'command.missing_params');
  assert.deepEqual(missing.params.missing, [2]);
  const quoted = resolve('repo "my org" "my repo"', config);
  assert.equal(quoted.url, 'https://github.com/my%20org/my%20repo');
  const optional = resolve('issue org repo', config);
  assert.equal(optional.url, 'https://github.com/org/repo/issues/');
  const withThird = resolve('issue org repo 42', config);
  assert.equal(withThird.url, 'https://github.com/org/repo/issues/42');
  const unicode = resolve('repo "ömer" "dünya"', config);
  assert.equal(unicode.url, 'https://github.com/%C3%B6mer/d%C3%BCnya');
});

test('exact command keys and custom command overrides are consistent', () => {
  const config = configWithCustom({ a: { name: 'Assistant', url: 'https://example.com/chat' } });
  assert.equal(resolve('a', config).url, 'https://example.com/chat');
  const reg = createRegistry(config);
  assert.equal(reg.getExact('a').name, 'Assistant');
  assert.equal(reg.visible().find((c) => c.key === 'a').name, 'Assistant');

  const deleted = deepClone(DEFAULT_CONFIG);
  deleted.commands.deleted = ['u', 'custom'];
  deleted.commands.custom = { custom: { name: 'Deleted custom', url: 'https://example.com' } };
  const reg2 = createRegistry(deleted);
  assert.equal(reg2.getExact('u'), null);
  assert.equal(reg2.getExact('custom')?.name, 'Deleted custom');
  assert.equal(reg2.getExact('custom') && deleted.commands.deleted.includes('custom'), true);
});

test('registry ordering, aliases and nested children are deterministic', () => {
  const config = deepClone(DEFAULT_CONFIG);
  config.commands.order = ['r', 'g', 't'];
  config.commands.custom = {
    z: { name: 'Zed', url: 'https://zed.example' },
    a2: { name: 'Alias Target', url: 'https://alias.example', aliases: ['gh', 'g', 'unique'] }
  };
  const reg = createRegistry(config);
  const keys = reg.list().map((c) => c.key);
  assert.deepEqual(keys.slice(0, 3), ['r', 'g', 't']);
  // Key wins over alias, first alias claim wins
  assert.equal(reg.getExact('g').name, 'GitHub');
  assert.equal(reg.get('gh').name, 'GitHub');
  assert.equal(reg.get('unique').key, 'a2');
  assert.deepEqual(
    reg.childrenOf('g').map((c) => c.key),
    ['g.i', 'g.p', 'g.n', 'g.s']
  );
  const first = createRegistry(config)
    .list()
    .map((c) => c.key);
  const second = createRegistry(config)
    .list()
    .map((c) => c.key);
  assert.deepEqual(first, second);
  assert.equal(first.length, new Set(first).size);
});

test('workspace registry applies extra, override, hidden and order without mutating global commands', () => {
  const config = deepClone(DEFAULT_CONFIG);
  config.commands.custom = { work: { name: 'Work', url: 'https://example.com' } };
  config.workspaces.items.push({
    id: 'dev',
    name: 'Development',
    icon: '',
    palette: 'nord',
    themeMode: 'dark',
    layout: 'list',
    background: null,
    layoutConfig: {},
    widgets: {},
    commands: {
      extra: { local: { name: 'Localhost', url: 'https://localhost:4000' } },
      hidden: ['a'],
      order: ['local', 'g'],
      overrides: { g: { name: 'GitHub Dev', url: 'https://github.com/org' } }
    }
  });
  config.workspaces.activeId = 'dev';
  const dev = createRegistry(config);
  assert.equal(dev.getExact('local').name, 'Localhost');
  assert.equal(dev.getExact('g').name, 'GitHub Dev');
  assert.equal(dev.getExact('g').hiddenInWorkspace, false);
  assert.equal(dev.getExact('a').hiddenInWorkspace, true);
  assert.equal(
    dev.visible().some((c) => c.key === 'a'),
    false
  );
  assert.equal(dev.list().find((c) => c.key === 'a').hiddenInWorkspace, true);
  assert.equal(dev.list()[0].key, 'local');
  assert.equal(dev.list()[1].key, 'g');

  // Global registry unaffected
  config.workspaces.activeId = 'default';
  const global = createRegistry(config);
  assert.equal(global.getExact('g').name, 'GitHub');
  assert.equal(global.getExact('local'), null);
  assert.equal(
    global.visible().some((c) => c.key === 'a'),
    true
  );
  assert.equal(global.getExact('g').hiddenInWorkspace, false);
  // Explicit workspace selection works without changing activeId
  const specified = createRegistry(config, { workspaceId: 'dev' });
  assert.equal(specified.getExact('g').name, 'GitHub Dev');
});

test('palette modes do not interfere with URLs or normal commands', () => {
  assert.equal(resolve('>settings').mode, 'action');
  assert.equal(resolve('@github').mode, 'tab');
  assert.equal(resolve('#docs').mode, 'bookmark');
  assert.equal(resolve('!w berlin').mode, 'bang');
  assert.equal(resolve('=125 * 1.19').mode, 'calculator');
  assert.equal(resolve('=125 * 1.19').payload, '125 * 1.19');
  assert.equal(resolve(':development').mode, 'workspace');
  assert.equal(resolve('?help').mode, 'help');
  assert.equal(resolve('~nord').mode, 'theme');
  assert.equal(resolve('https://example.com/a#b').type, 'url');
  assert.equal(resolve('example.com/path?x=1#frag').type, 'url');
  assert.equal(resolve('g/omerdduran').type, 'path');
});

test('bangs resolve and validate unknown keys', () => {
  const ok = resolveBang(DEFAULT_CONFIG, 'w berlin');
  assert.equal(ok.type, 'bang-result');
  assert.equal(ok.url, 'https://en.wikipedia.org/w/index.php?search=berlin');
  const list = resolveBang(DEFAULT_CONFIG, '');
  assert.equal(list.type, 'bang-list');
  assert.ok(list.bangs.some((b) => b.key === 'w'));
  const unknown = resolveBang(DEFAULT_CONFIG, 'zzz test');
  assert.equal(unknown.type, 'error');
  assert.equal(unknown.code, 'bang.unknown');
  const preview = resolveBang(DEFAULT_CONFIG, 'w');
  assert.equal(preview.type, 'bang-preview');
  const custom = deepClone(DEFAULT_CONFIG);
  custom.search.bangs.custom = { name: 'Custom', template: 'https://search.example/?q={}' };
  assert.equal(resolveBang(custom, 'custom hello world').url, 'https://search.example/?q=hello%20world');
});

test('search engines, encoding and fallback behavior', () => {
  const config = deepClone(DEFAULT_CONFIG);
  assert.equal(getSearchEngine(config, 'duckduckgo').template, 'https://duckduckgo.com/?q={}');
  const custom = deepClone(DEFAULT_CONFIG);
  custom.search.customEngines = { mys: { name: 'Mine', template: 'https://search.example/find?q={}&lang=en' } };
  custom.search.engine = 'mys';
  const r = resolve('merhaba dünya & more', custom);
  assert.equal(r.type, 'search');
  assert.equal(r.url, 'https://search.example/find?q=merhaba%20d%C3%BCnya%20%26%20more&lang=en');
  // Command without template does not silently drop the search text
  const config2 = configWithCustom({ plain: { name: 'Plain', url: 'https://example.com' } });
  assert.equal(resolve('plain something', config2).type, 'search');
  // Unknown command search
  assert.equal(resolve('just some words').type, 'search');
  assert.ok(resolve('just some words').url.includes('just%20some%20words'));
});

test('launch group pseudo-command start resolves exact and fuzzy group names', () => {
  const config = deepClone(DEFAULT_CONFIG);
  config.launchGroups = [
    {
      id: 'thesis',
      name: 'Thesis',
      items: [
        { label: 'Portal', url: 'https://example.edu' },
        { label: 'Scholar', url: 'https://scholar.example' }
      ],
      openIn: 'tabs',
      background: false,
      pinned: false
    },
    {
      id: 'news',
      name: 'Morning News',
      items: [{ label: 'News', url: 'https://news.example' }],
      openIn: 'tabs',
      background: false,
      pinned: false
    }
  ];
  const exact = resolve('start thesis', config);
  assert.equal(exact.type, 'launch-group');
  assert.equal(exact.group.id, 'thesis');
  assert.equal(resolve('start', config).type, 'launch-groups');
  assert.equal(resolve('start morning', config).type, 'launch-group');
  assert.equal(resolve('start missing', config).type, 'error');
  assert.equal(resolve('start missing', config).code, 'group.not_found');
  // A user command named start takes precedence over the pseudo-command.
  const custom = configWithCustom({ start: { name: 'Start', url: 'https://start.example' } });
  custom.launchGroups = config.launchGroups;
  assert.equal(resolve('start thesis', custom).type, 'search');
});

test('contextual suggestions include nested children, suggestions, aliases and fuzzy matches', () => {
  const reg = createRegistry(DEFAULT_CONFIG);
  const suggestions = getSuggestions('g', { config: DEFAULT_CONFIG, registry: reg, limit: 10 });
  assert.deepEqual(
    suggestions.slice(0, 4).map((s) => s.key),
    ['g.i', 'g.p', 'g.n', 'g.s']
  );
  assert.ok(suggestions.some((s) => s.reason === 'alias' && s.key === 'gh'));
  const tSuggestions = getSuggestions('t', { config: DEFAULT_CONFIG, registry: reg, limit: 10 });
  assert.ok(tSuggestions.some((s) => s.key === 't-de'));
  const fuzzy = getSuggestions('gith', { config: DEFAULT_CONFIG, registry: reg, limit: 10 });
  assert.ok(fuzzy.some((s) => s.key === 'g'));
  const disabled = deepClone(DEFAULT_CONFIG);
  disabled.search.suggestions = false;
  const noFuzzy = getSuggestions('gith', { config: disabled, registry: createRegistry(disabled), limit: 10 });
  assert.equal(noFuzzy.length, 0);
  assert.deepEqual(getSuggestions('', { config: DEFAULT_CONFIG, registry: reg }), []);
});

test('omnibox navigation helper only returns URL-producing resolutions', () => {
  const reg = createRegistry(DEFAULT_CONFIG);
  const nav = resolveNavigation('g/omerdduran', { config: DEFAULT_CONFIG, registry: reg });
  assert.equal(nav.ok, true);
  assert.equal(nav.url, 'https://github.com/omerdduran');
  const bang = resolveNavigation('!w berlin', { config: DEFAULT_CONFIG, registry: reg });
  assert.equal(bang.ok, true);
  assert.equal(bang.url, 'https://en.wikipedia.org/w/index.php?search=berlin');
  const mode = resolveNavigation('>settings', { config: DEFAULT_CONFIG, registry: reg });
  assert.equal(mode.ok, false);
  assert.equal(
    resolveNavigation('nix firefox', { config: DEFAULT_CONFIG, registry: reg }).url.startsWith('https://duckduckgo.com/?q=nix%20firefox'),
    true
  );
});

test('fuzzy ranking is deterministic and prioritizes key > alias > name > prefix > boundary > fuzzy', () => {
  const commands = [
    { key: 'z', name: 'GitHub Helper', aliases: ['helper'] },
    { key: 'git', name: 'Version Control', aliases: ['vcs'] },
    { key: 'g', name: 'GitHub', aliases: ['gh'] },
    { key: 'my-github', name: 'My GitHub' },
    { key: 'x', name: 'Something', aliases: ['github'] }
  ];
  const g = searchCommands('g', commands, 10);
  assert.equal(g[0].command.key, 'g');
  assert.equal(g[0].tier, 'key-exact');
  const gh = searchCommands('gh', commands, 10);
  assert.equal(gh[0].command.key, 'g');
  assert.equal(gh[0].tier, 'alias-exact');
  // Exact alias outranks exact name per ranking priority.
  const github = searchCommands('github', commands, 10);
  assert.equal(github[0].command.key, 'x');
  assert.equal(github[0].tier, 'alias-exact');
  const nameOnly = searchCommands('Version Control', commands, 10);
  assert.equal(nameOnly[0].command.key, 'git');
  assert.equal(nameOnly[0].tier, 'name-exact');
  const prefix = scoreCommand('gith', { key: 'zzz', name: 'GitHub' });
  assert.ok(prefix && prefix.tier === 'name-prefix');
  const fuzzy = fuzzyMatch('ghb', 'github');
  assert.ok(fuzzy && fuzzy.score > 0);
  assert.equal(fuzzyMatch('xyz', 'github'), null);
  // Unicode/Turkish
  assert.ok(fuzzyMatch('istan', 'İstanbul'));
  assert.ok(fuzzyMatch('du', 'Dünya'));
  const ranked = searchItems('nord', [
    { id: 'a', terms: ['Nord'] },
    { id: 'b', terms: ['Monochrome'] }
  ]);
  assert.deepEqual(
    ranked.map((r) => r.item.id),
    ['a']
  );
  const deterministic1 = searchCommands('git', commands, 10).map((x) => x.command.key);
  const deterministic2 = searchCommands('git', commands, 10).map((x) => x.command.key);
  assert.deepEqual(deterministic1, deterministic2);
});

test('toStoredCommand strips internal registry fields and empty values', () => {
  const reg = createRegistry(DEFAULT_CONFIG);
  const stored = toStoredCommand({ ...reg.getExact('g'), hidden: false, extra: 'nope' });
  assert.deepEqual(stored, { name: 'GitHub', url: 'https://github.com', aliases: ['gh'], category: 'Development' });
});
