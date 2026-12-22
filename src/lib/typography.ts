export function frenchSpacing(s: string): string {
  return s.replace(/ ([?!:;»])/g, '\u00a0$1').replace(/« /g, '«\u00a0')
}
