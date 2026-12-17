/**
 * Opens an email preview in its own tab. Any admin can write a template's
 * HTML, and a page opened from here counts as Kicko itself, so a script in it
 * could take over the session of whoever is looking. The email therefore goes
 * inside a sandboxed frame, where scripts can't run, like the small preview.
 */
export function openEmailPreview(html: string): void {
  const escaped = html.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Email preview</title><style>html,body{margin:0;height:100%}iframe{display:block;width:100%;height:100%;border:0;background:#fff}</style></head><body><iframe title="Email preview" sandbox="" srcdoc="${escaped}"></iframe></body></html>`;
  const url = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
