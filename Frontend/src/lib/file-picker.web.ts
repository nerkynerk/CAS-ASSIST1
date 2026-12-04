import type { PickedFile } from './file-picker-types';

/** Opens the browser's file chooser. Resolves null when the person cancels. */
export function pickFile(accept: readonly string[]): Promise<PickedFile | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept.join(',');
    input.style.display = 'none';
    let settled = false;
    const finish = (file: PickedFile | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      finish(file ? { name: file.name, size: file.size, mimeType: file.type, body: file } : null);
    });
    input.addEventListener('cancel', () => finish(null));
    document.body.appendChild(input);
    input.click();
  });
}
