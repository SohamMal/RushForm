/** Computer messages name keys ("PRESS P", "1 = ABS"): drop those parts, they mean nothing on a phone. */
export function withoutKeys(text: string): string {
  return text.split(' · ').filter((p) => !/\b(PRESS|ENTER|ESC)\b|^\S{1,3} = /i.test(p)).join(' · ').replace(/\s*⏎/g, '').trim();
}
