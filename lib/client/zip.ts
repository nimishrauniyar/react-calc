export async function downloadZip(name: string, files: Record<string, string>) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const dir = zip.folder(name)!;
  for (const [path, content] of Object.entries(files)) dir.file(path, content);
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
