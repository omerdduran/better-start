// @ts-check
import { getLanguage, t } from '../../../locales/index.js';
import { searchLocations } from '../../../services/geocoding.js';
import { h, inputRow, rangeRow, selectRow, textareaRow, toggleRow, translateError } from '../controls.js';
import { banner, disabledIfReadonly, sectionHeader, updateConfig } from '../helpers.js';

/**
 * @param {any} ctx
 */
export function renderWidgets(ctx) {
  const config = ctx.store.getConfig();
  const root = h('div');
  root.append(
    sectionHeader(t('settings.widgets.title')),
    ctx.readonly ? banner(t('settings.managedConfigHint'), 'warn') : '',
    h('p', { class: 'inline-note', text: t('settings.widgets.localOnlyNote') })
  );

  // Weather
  const weatherGroup = h('div', { class: 'setting-group' }, h('h4', { text: t('settings.widgets.weather') }));
  const weatherEnabled = config.widgets.weather.enabled && config.privacy.weather;
  weatherGroup.append(
    banner(t('settings.widgets.weatherDisclosure')),
    toggleRow({
      label: t('settings.widgets.weather'),
      hint: t('settings.widgets.weatherProvider'),
      checked: weatherEnabled,
      disabled: ctx.readonly,
      onChange: async (checked) => {
        if (checked && typeof ctx.browser?.permissions?.requestDataCollection === 'function') {
          const consent = await ctx.browser.permissions.requestDataCollection(['locationInfo']);
          if (!consent.granted) {
            ctx.toast?.(t('settings.privacy.dataConsentDenied'), 'error');
            ctx.panel?.showSection?.('widgets');
            return;
          }
        }
        await updateConfig(ctx, (draft) => {
          draft.widgets.weather.enabled = checked;
          draft.privacy.weather = checked;
        });
      }
    })
  );
  if (config.widgets.weather.enabled && !config.privacy.weather) {
    weatherGroup.append(banner(t('settings.widgets.weatherPrivacyOff'), 'warn'));
  }
  const locId = `weather-location-${Math.random().toString(36).slice(2, 8)}`;
  const locationInput = h('input', {
    id: locId,
    type: 'text',
    class: 'text wide',
    value: config.widgets.weather.location,
    placeholder: t('settings.widgets.weatherLocationPlaceholder'),
    disabled: ctx.readonly,
    attrs: { 'aria-label': t('settings.widgets.weatherLocation'), maxlength: '120', autocomplete: 'off' }
  });
  const suggestions = h('div', {
    class: 'item-list',
    hidden: true,
    attrs: { role: 'listbox', 'aria-label': t('settings.widgets.geocoding') }
  });
  const geoStatus = h('p', { class: 'inline-note', hidden: true });
  locationInput.addEventListener('change', () => {
    updateConfig(ctx, (draft) => {
      draft.widgets.weather.location = locationInput.value.trim().slice(0, 120);
    });
  });
  let geoController = null;
  let geoTimer = null;
  const hideSuggestions = () => {
    suggestions.hidden = true;
    suggestions.replaceChildren();
  };
  locationInput.addEventListener('input', () => {
    const query = locationInput.value.trim();
    if (geoTimer) clearTimeout(geoTimer);
    if (geoController) geoController.abort();
    if (!ctx.store.getConfig().privacy.geocoding) {
      hideSuggestions();
      geoStatus.hidden = false;
      geoStatus.textContent = t('settings.widgets.geocodingDenied');
      return;
    }
    geoStatus.hidden = true;
    if (query.length < 2) {
      hideSuggestions();
      return;
    }
    geoTimer = setTimeout(async () => {
      geoTimer = null;
      const controller = new AbortController();
      geoController = controller;
      try {
        const results = await searchLocations(query, {
          signal: controller.signal,
          language: getLanguage()
        });
        if (controller.signal.aborted) return;
        suggestions.replaceChildren();
        if (!results.length) {
          suggestions.hidden = true;
          return;
        }
        for (const result of results) {
          const btn = h('button', { type: 'button', class: 'btn', text: result.label, attrs: { role: 'option' } });
          btn.addEventListener('click', async () => {
            locationInput.value = result.label;
            suggestions.hidden = true;
            suggestions.replaceChildren();
            await updateConfig(ctx, (draft) => {
              draft.widgets.weather.location = result.label.slice(0, 120);
            });
          });
          suggestions.append(btn);
        }
        suggestions.hidden = false;
      } catch (error) {
        if (error?.code === 'geocoding.aborted') return;
        suggestions.hidden = true;
      }
    }, 300);
  });
  ctx.addCleanup?.(() => {
    if (geoTimer) clearTimeout(geoTimer);
    if (geoController) geoController.abort();
  });
  weatherGroup.append(
    h(
      'div',
      { class: 'setting-row vertical' },
      h('label', { class: 'setting-label', htmlFor: locId }, h('span', { class: 'label', text: t('settings.widgets.weatherLocation') })),
      locationInput,
      suggestions,
      geoStatus
    ),
    toggleRow({
      label: t('settings.widgets.geocoding'),
      hint: t('settings.widgets.geocodingDisclosure'),
      checked: config.privacy.geocoding,
      disabled: ctx.readonly,
      onChange: async (checked) => {
        if (checked && typeof ctx.browser?.permissions?.requestDataCollection === 'function') {
          const consent = await ctx.browser.permissions.requestDataCollection(['locationInfo', 'searchTerms']);
          if (!consent.granted) {
            ctx.toast?.(t('settings.privacy.dataConsentDenied'), 'error');
            ctx.panel?.showSection?.('widgets');
            return;
          }
        }
        const ok = await updateConfig(ctx, (draft) => {
          draft.privacy.geocoding = checked;
        });
        if (!checked) {
          if (geoController) geoController.abort();
          hideSuggestions();
        }
        if (ok) ctx.panel.showSection('widgets');
      }
    }),
    selectRow({
      label: t('settings.widgets.weatherUnits'),
      value: config.widgets.weather.units,
      options: [
        { value: 'celsius', label: t('settings.widgets.celsius') },
        { value: 'fahrenheit', label: t('settings.widgets.fahrenheit') }
      ],
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.weather.units = value;
        })
    }),
    toggleRow({
      label: t('settings.widgets.humidity'),
      checked: config.widgets.weather.humidity,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.weather.humidity = checked;
        })
    }),
    toggleRow({
      label: t('settings.widgets.wind'),
      checked: config.widgets.weather.wind,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.weather.wind = checked;
        })
    }),
    toggleRow({
      label: t('settings.widgets.uv'),
      checked: config.widgets.weather.uv,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.weather.uv = checked;
        })
    }),
    toggleRow({
      label: t('settings.widgets.forecast'),
      checked: config.widgets.weather.forecast,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.weather.forecast = checked;
        })
    })
  );
  root.append(weatherGroup);

  // Clock
  const clockGroup = h('div', { class: 'setting-group' }, h('h4', { text: t('settings.widgets.clock') }));
  clockGroup.append(
    toggleRow({
      label: t('settings.widgets.clock'),
      checked: config.widgets.clock.enabled,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.clock.enabled = checked;
        })
    }),
    toggleRow({
      label: t('settings.widgets.clock24h'),
      checked: config.widgets.clock.format24h,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.clock.format24h = checked;
        })
    }),
    toggleRow({
      label: t('settings.widgets.clockDate'),
      checked: config.widgets.clock.showDate,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.clock.showDate = checked;
        })
    }),
    toggleRow({
      label: t('settings.widgets.clockSeconds'),
      checked: config.widgets.clock.showSeconds,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.clock.showSeconds = checked;
        })
    }),
    toggleRow({
      label: t('settings.widgets.clockAnalog'),
      checked: config.widgets.clock.analog,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.clock.analog = checked;
        })
    }),
    selectRow({
      label: t('settings.widgets.clockDateFormat'),
      value: config.widgets.clock.dateFormat,
      options: ['long', 'medium', 'short', 'iso'].map((value) => ({
        value,
        label: t(`settings.widgets.${value === 'iso' ? 'dateIso' : `date${value[0].toUpperCase()}${value.slice(1)}`}`)
      })),
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.clock.dateFormat = value;
        })
    }),
    textareaRow({
      label: t('settings.widgets.clockZones'),
      hint: t('settings.widgets.clockZonesHint'),
      value: config.widgets.clock.secondaryTimezones,
      rows: 3,
      placeholder: 'London=Europe/London\nNew York=America/New_York',
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.clock.secondaryTimezones = value.slice(0, 2000);
        })
    })
  );
  root.append(clockGroup);

  // Optional simple widgets toggles
  const simpleGroup = h('div', { class: 'setting-group' }, h('h4', { text: t('settings.widgets.title') }));
  const simpleIds = [
    'calendar',
    'countdown',
    'notes',
    'todo',
    'pomodoro',
    'stopwatch',
    'timer',
    'yearProgress',
    'weekNumber',
    'readingList',
    'sunrise'
  ];
  for (const id of simpleIds) {
    simpleGroup.append(
      toggleRow({
        label: t(`settings.widgets.${id}`),
        checked: config.widgets[id].enabled,
        disabled: ctx.readonly,
        onChange: (checked) =>
          updateConfig(ctx, (draft) => {
            draft.widgets[id].enabled = checked;
          })
      })
    );
  }
  // Calendar settings
  simpleGroup.append(
    selectRow({
      label: t('settings.widgets.calendarFirstDay'),
      value: config.widgets.calendar.firstDay,
      options: [
        { value: 'locale', label: t('settings.widgets.firstDayLocale') },
        { value: 'monday', label: t('settings.widgets.firstDayMonday') },
        { value: 'sunday', label: t('settings.widgets.firstDaySunday') }
      ],
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.calendar.firstDay = value;
        })
    }),
    toggleRow({
      label: t('settings.widgets.weekNumbers'),
      checked: config.widgets.calendar.weekNumbers,
      disabled: ctx.readonly,
      onChange: (checked) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.calendar.weekNumbers = checked;
        })
    })
  );
  // Pomodoro settings
  simpleGroup.append(
    rangeRow({
      label: t('settings.widgets.focusMinutes'),
      value: config.widgets.pomodoro.focusMinutes,
      min: 1,
      max: 120,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.pomodoro.focusMinutes = Math.round(value);
        })
    }),
    rangeRow({
      label: t('settings.widgets.shortBreakMinutes'),
      value: config.widgets.pomodoro.shortBreakMinutes,
      min: 1,
      max: 60,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.pomodoro.shortBreakMinutes = Math.round(value);
        })
    }),
    rangeRow({
      label: t('settings.widgets.longBreakMinutes'),
      value: config.widgets.pomodoro.longBreakMinutes,
      min: 1,
      max: 90,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.pomodoro.longBreakMinutes = Math.round(value);
        })
    }),
    rangeRow({
      label: t('settings.widgets.longBreakEvery'),
      value: config.widgets.pomodoro.longBreakEvery,
      min: 1,
      max: 12,
      disabled: ctx.readonly,
      onChange: (value) =>
        updateConfig(ctx, (draft) => {
          draft.widgets.pomodoro.longBreakEvery = Math.round(value);
        })
    })
  );
  // Sunrise coordinates
  const latInput = h('input', {
    type: 'number',
    step: 'any',
    min: '-90',
    max: '90',
    value: config.widgets.sunrise.latitude === null ? '' : String(config.widgets.sunrise.latitude),
    disabled: ctx.readonly,
    attrs: { 'aria-label': t('settings.widgets.latitude') }
  });
  const lonInput = h('input', {
    type: 'number',
    step: 'any',
    min: '-180',
    max: '180',
    value: config.widgets.sunrise.longitude === null ? '' : String(config.widgets.sunrise.longitude),
    disabled: ctx.readonly,
    attrs: { 'aria-label': t('settings.widgets.longitude') }
  });
  const coordsError = h('p', { class: 'inline-error', attrs: { role: 'alert' } });
  const saveCoords = async () => {
    coordsError.textContent = '';
    const latText = latInput.value.trim();
    const lonText = lonInput.value.trim();
    if (!latText && !lonText) {
      await updateConfig(ctx, (draft) => {
        draft.widgets.sunrise.latitude = null;
        draft.widgets.sunrise.longitude = null;
      });
      return;
    }
    const lat = Number(latText);
    const lon = Number(lonText);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      coordsError.textContent = t('validation.widget.number');
      return;
    }
    await updateConfig(ctx, (draft) => {
      draft.widgets.sunrise.latitude = lat;
      draft.widgets.sunrise.longitude = lon;
    });
  };
  latInput.addEventListener('change', saveCoords);
  lonInput.addEventListener('change', saveCoords);
  simpleGroup.append(
    h('h4', { text: t('settings.widgets.sunrise') }),
    h('p', { class: 'inline-note', text: t('settings.widgets.sunriseHint') }),
    h(
      'div',
      { class: 'form-row' },
      h('label', { class: 'form-field' }, h('span', { text: t('settings.widgets.latitude') }), latInput),
      h('label', { class: 'form-field' }, h('span', { text: t('settings.widgets.longitude') }), lonInput)
    ),
    coordsError,
    h('p', { class: 'inline-note', text: t('settings.widgets.geocodingProvider') })
  );
  root.append(simpleGroup);
  void translateError;
  void inputRow;
  return disabledIfReadonly(ctx, root);
}
