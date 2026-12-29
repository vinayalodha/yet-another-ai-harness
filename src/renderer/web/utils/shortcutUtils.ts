export function isMacPlatform(): boolean {
  const platform = (navigator as any).userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac/i.test(platform);
}

export function shortcutLabel(key: string): string {
  const mac = isMacPlatform();
  if (key === '⇧P') return mac ? '⌘⇧P' : 'Ctrl+Shift+P';
  if (key === '⌥↑') return mac ? '⌘⌥↑' : 'Ctrl+Alt+↑';
  if (key === '⌥↓') return mac ? '⌘⌥↓' : 'Ctrl+Alt+↓';
  return mac ? `⌘${key}` : `Ctrl+${key}`;
}

export function hasPrimaryModifier(event: KeyboardEvent): boolean {
  return event.metaKey || event.ctrlKey;
}
