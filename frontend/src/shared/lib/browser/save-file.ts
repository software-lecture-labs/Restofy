/** Some browsers read the file only after the click has returned. */
const releaseAfter = 10_000;

/** Hands a file to the browser to be saved under the given name. */
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), releaseAfter);
}
