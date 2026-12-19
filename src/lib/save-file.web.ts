/** Web build of save-file.ts: the browser downloads the file. */
export async function saveTextFile(name: string, content: string, mimeType: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked once the download has started.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
