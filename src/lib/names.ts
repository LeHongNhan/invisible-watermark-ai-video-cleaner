export const defaultName = (name: string) => name.replace(/\.[^.]+$/, '') + '-clean';
export function outputName(original: string, value: string, extension: string) {
  const stem = (value.trim() || defaultName(original)).replace(/\.(mp4|webm)$/i, '');
  if (!stem || /[<>:"/\\|?*\x00-\x1f]/.test(stem) || /[. ]$/.test(stem))
    throw new Error('Tên file chứa ký tự không hợp lệ trên Windows.');
  const reserved = /^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i;
  if (reserved.test(stem.split('.')[0]) || (stem + '.' + extension).length > 255)
    throw new Error('Tên file quá dài hoặc là tên dành riêng của Windows.');
  return stem + '.' + extension;
}
export function validateNames(items: { id: string; file: File; outputName: string; result?: { name: string } }[], extension: string) {
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const item of items) {
    const name = item.result?.name ?? outputName(item.file.name, item.outputName, extension);
    if (used.has(name.toLocaleLowerCase('vi'))) throw new Error('Trùng tên đầu ra: ' + name + '. Bạn có thể sửa tên trên từng dòng.');
    used.add(name.toLocaleLowerCase('vi'));
    names.set(item.id, name);
  }
  return names;
}

