export function toBinFileName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.png$/i, '');
  const safeBase = withoutExtension
    .replace(/[\\/\0<>:"|?*\u0001-\u001f]/g, '-')
    .replace(/\.{2,}/g, '.')
    .trim();
  return `${safeBase || 'map'}.bin`;
}

export function makeUniqueFileName(
  requestedName: string,
  usedNames: Set<string>,
): string {
  const extensionIndex = requestedName.lastIndexOf('.');
  const base =
    extensionIndex > 0 ? requestedName.slice(0, extensionIndex) : requestedName;
  const extension =
    extensionIndex > 0 ? requestedName.slice(extensionIndex) : '';
  let candidate = requestedName;
  let suffix = 2;

  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${base}-${suffix}${extension}`;
    suffix++;
  }

  usedNames.add(candidate.toLowerCase());
  return candidate;
}
