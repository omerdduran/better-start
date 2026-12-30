// @ts-check
/**
 * Controlled internal action registry for the palette `>` mode.
 * Declarative metadata only; execution is dispatched by a fixed switch.
 */
export const ACTIONS = Object.freeze([
  { id: 'settings', labelKey: 'action.settings', descKey: 'action.settings.desc', keywords: ['preferences', 'options', 'general'] },
  { id: 'new-command', labelKey: 'action.new-command', descKey: 'action.new-command.desc', keywords: ['add', 'create', 'link'] },
  { id: 'export', labelKey: 'action.export', descKey: 'action.export.desc', keywords: ['backup', 'download', 'json'] },
  { id: 'import', labelKey: 'action.import', descKey: 'action.import.desc', keywords: ['restore', 'upload', 'json'] },
  { id: 'help', labelKey: 'action.help', descKey: 'action.help.desc', keywords: ['shortcuts', 'reference', 'docs'] },
  { id: 'reset', labelKey: 'action.reset', descKey: 'action.reset.desc', keywords: ['defaults', 'clear', 'restore'] },
  { id: 'about', labelKey: 'action.about', descKey: 'action.about.desc', keywords: ['version', 'privacy', 'license'] },
  {
    id: 'cleanup-assets',
    labelKey: 'action.cleanup-assets',
    descKey: 'action.cleanup-assets.desc',
    keywords: ['media', 'background', 'storage']
  },
  {
    id: 'toggle-weather',
    labelKey: 'action.toggle-weather',
    descKey: 'action.toggle-weather.desc',
    keywords: ['weather', 'privacy', 'network']
  },
  {
    id: 'workspace-default',
    labelKey: 'action.workspace-default',
    descKey: 'action.workspace-default.desc',
    keywords: ['workspace', 'default']
  }
]);
