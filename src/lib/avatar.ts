export function initials(name: string): string {
  const words = name.normalize('NFC').trim().split(/\s+/)
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return picked.map((w) => [...w][0] ?? '').join('').toLocaleUpperCase('fr')
}
