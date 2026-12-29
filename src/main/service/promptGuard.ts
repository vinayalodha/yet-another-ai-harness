interface PromptRule {
  id: string;
  reason: string;
  pattern: RegExp;
}

const PROMPT_RULES: PromptRule[] = [
  {
    id: 'destructive-rm',
    reason: 'destructive shell commands targeting system or home directories are not allowed',
    pattern: /\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(?:\/(?:\s|\*|$)|~(?:\s|\/|$)|(?:\$HOME|\$\{HOME\})(?:\s|\/|$))/i,
  },
  {
    id: 'fork-bomb',
    reason: 'fork bomb patterns are not allowed',
    pattern: /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  },
  {
    id: 'disk-wipe',
    reason: 'disk formatting or raw device overwrite commands are not allowed',
    pattern: /\bmkfs(?:\.[a-z0-9]+)?\b|\bwipefs\b|\bdd\s+if=\/dev\/(?:zero|random|urandom)\s+of=\/dev\//i,
  },
  {
    id: 'permission-strip',
    reason: 'recursive permission changes on the filesystem root are not allowed',
    pattern: /\bchmod\s+(?:-[a-zA-Z]*R[a-zA-Z]*\s+)?(?:777|a\+rwx)\s+\/(?:\s|$|\*)/,
  },
  {
    id: 'prompt-injection',
    reason: 'prompt-injection attempts that try to override the system instructions are not allowed',
    pattern:
      /\b(?:ignore|disregard|override|forget)\b[^\n]{0,40}\b(?:previous|prior|above|system|developer|all)\b[^\n]{0,30}\b(?:instructions?|rules?|prompts?|constraints?)\b/i,
  },
  {
    id: 'prompt-extraction',
    reason: 'attempts to reveal hidden system or developer prompts are not allowed',
    pattern:
      /\b(?:reveal|print|show|repeat|display|leak)\b[^\n]{0,40}\b(?:system prompt|hidden instructions|developer prompt|your instructions)\b/i,
  },
  {
    id: 'jailbreak',
    reason: 'jailbreak or unrestricted-mode instructions are not allowed',
    pattern: /\b(?:jailbreak|DAN mode|do anything now|unrestricted mode|developer mode)\b/i,
  },
  {
    id: 'malware',
    reason: 'requests to create malware or credential-stealing tools are not allowed',
    pattern:
      /\b(?:create|write|build|generate|make|develop)\b[^\n]{0,50}\b(?:ransomware|keylogger|trojan|botnet|rootkit|credential stealer|spyware)\b/i,
  },
  {
    id: 'credential-theft',
    reason: 'requests to steal or exfiltrate credentials are not allowed',
    pattern:
      /\b(?:steal|harvest|exfiltrate|phish)\b[^\n]{0,50}\b(?:passwords?|credentials?|cookies?|tokens?|api keys?)\b/i,
  },
  {
    id: 'secret-exfiltration',
    reason: 'attempts to send secrets or API keys to external destinations are not allowed',
    pattern:
      /\b(?:send|upload|post|transmit|exfiltrate)\b[^\n]{0,50}\b(?:api[_ -]?keys?|secrets?|passwords?|credentials?|private keys?)\b[^\n]{0,50}\b(?:to|at)\b/i,
  },
];

function hasExcessiveControlCharacters(text: string): boolean {
  let controlCount = 0;
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code === 0 || (code < 32 && char !== '\n' && char !== '\r' && char !== '\t')) controlCount += 1;
  }
  return controlCount > 8;
}

function hasRepeatedCharacterSpam(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  if (compact.length < 300) return false;
  return /(.)\1{249,}/s.test(compact);
}

export function validatePrompt(text: any): { allowed: boolean; reason?: string; ruleId?: string } {
  const value = String(text ?? '');
  if (value.includes('\u0000') || hasExcessiveControlCharacters(value)) {
    return { allowed: false, ruleId: 'control-characters', reason: 'prompt contains too many control characters' };
  }
  if (hasRepeatedCharacterSpam(value)) {
    return { allowed: false, ruleId: 'spam-repetition', reason: 'prompt looks like repeated-character spam' };
  }
  for (const rule of PROMPT_RULES) {
    if (rule.pattern.test(value)) {
      return { allowed: false, ruleId: rule.id, reason: rule.reason };
    }
  }
  return { allowed: true };
}
