// @ts-check
/**
 * @param {string} filename
 * @param {string} text
 * @param {string} [mime]
 */
export function downloadText(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Open a file picker and resolve with text content (or null when cancelled).
 * @param {{ accept?: string, maxBytes?: number, maxSize?: number }} [options]
 * @returns {Promise<{ name: string, text: string, size: number, tooLarge?: boolean, error?: string } | null>}
 */
export function pickTextFile(options = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = options.accept ?? '.json,application/json';
    input.style.position = 'fixed';
    input.style.opacity = '0';
    input.style.pointerEvents = 'none';
    document.body.append(input);
    let settled = false;
    const finish = (/** @type {any} */ value) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      if (options.maxBytes && file.size > options.maxBytes) {
        finish({ name: file.name, text: '', size: file.size, tooLarge: true, error: 'file_too_large' });
        return;
      }
      try {
        const text = await file.text();
        finish({ name: file.name, text, size: file.size });
      } catch {
        finish({ name: file.name, text: '', size: file.size, error: 'read_failed' });
      }
    });
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}
