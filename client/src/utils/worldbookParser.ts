export interface ParsedWorldbookEntry {
  uid: string | number;
  comment: string;
  content: string;
  keys: string[];
  secondaryKeys: string[];
  constant: boolean;
  selective: boolean;
  enabled: boolean;
  position: number | string;
  order: number;
  depth?: number;
  probability?: number;
  useProbability?: boolean;
  scanDepth?: number | null;
  caseSensitive?: boolean | null;
  matchWholeWords?: boolean | null;
  excludeRecursion?: boolean;
  preventRecursion?: boolean;
  delayUntilRecursion?: boolean;
  group?: string;
  groupOverride?: boolean;
  groupWeight?: number;
  sticky?: number;
  cooldown?: number;
  delay?: number;
  raw: Record<string, unknown>;
}

export interface ParsedWorldbook {
  fileName: string;
  name: string;
  description: string;
  entries: ParsedWorldbookEntry[];
  totalTokensApprox: number;
}

const POSITION_LABELS: Record<string, string> = {
  '0': '角色定义之前 (Before Char)',
  '1': '角色定义之后 (After Char)',
  '2': '作者注释之前 (Before AN)',
  '3': '作者注释之后 (After AN)',
  '4': '@D 注入深度 (At Depth)',
  '5': '示例消息之前 (Before EM)',
  '6': '示例消息之后 (After EM)',
  before_char: '角色定义之前 (Before Char)',
  after_char: '角色定义之后 (After Char)',
  before_an: '作者注释之前 (Before AN)',
  after_an: '作者注释之后 (After AN)',
};

export function getPositionLabel(pos: number | string | undefined): string {
  if (pos === undefined || pos === null) return '未指定';
  const key = String(pos);
  return POSITION_LABELS[key] || `位置 ${key}`;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // 粗略估算：英文约 4 字符 1 token，中文约 1.5 字符 1 token
  let cjk = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0x2e80) cjk++;
  }
  const nonCjk = text.length - cjk;
  return Math.ceil(cjk / 1.5 + nonCjk / 4);
}

function normalizeKeys(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((k) => String(k).trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeEntry(raw: Record<string, unknown>, index: number): ParsedWorldbookEntry {
  const uid = (raw.uid ?? raw.id ?? index) as string | number;
  const comment = String(raw.comment ?? raw.title ?? raw.name ?? '').trim();
  const content = String(raw.content ?? '');
  const keys = normalizeKeys(raw.key ?? raw.keys);
  const secondaryKeys = normalizeKeys(raw.keysecondary ?? raw.secondary_keys);
  const constant = Boolean(raw.constant);
  const selective = raw.selective !== undefined ? Boolean(raw.selective) : !constant;
  const enabled = raw.disable !== undefined ? !Boolean(raw.disable) : raw.enabled !== undefined ? Boolean(raw.enabled) : true;

  return {
    uid,
    comment,
    content,
    keys,
    secondaryKeys,
    constant,
    selective,
    enabled,
    position: (raw.position ?? 0) as number | string,
    order: typeof raw.order === 'number' ? raw.order : typeof raw.insertion_order === 'number' ? raw.insertion_order : 100,
    depth: typeof raw.depth === 'number' ? raw.depth : undefined,
    probability: typeof raw.probability === 'number' ? raw.probability : undefined,
    useProbability: typeof raw.useProbability === 'boolean' ? raw.useProbability : undefined,
    scanDepth: typeof raw.scanDepth === 'number' ? raw.scanDepth : null,
    caseSensitive: typeof raw.caseSensitive === 'boolean' ? raw.caseSensitive : null,
    matchWholeWords: typeof raw.matchWholeWords === 'boolean' ? raw.matchWholeWords : null,
    excludeRecursion: Boolean(raw.excludeRecursion),
    preventRecursion: Boolean(raw.preventRecursion),
    delayUntilRecursion: Boolean(raw.delayUntilRecursion),
    group: raw.group ? String(raw.group) : undefined,
    groupOverride: Boolean(raw.groupOverride),
    groupWeight: typeof raw.groupWeight === 'number' ? raw.groupWeight : undefined,
    sticky: typeof raw.sticky === 'number' ? raw.sticky : undefined,
    cooldown: typeof raw.cooldown === 'number' ? raw.cooldown : undefined,
    delay: typeof raw.delay === 'number' ? raw.delay : undefined,
    raw,
  };
}

export function parseWorldbookJson(jsonText: string, fileName: string): ParsedWorldbook {
  const data = JSON.parse(jsonText) as unknown;
  if (!data || typeof data !== 'object') {
    throw new Error('无效的 JSON 文件：根节点必须是对象或数组');
  }

  let rawEntries: Record<string, unknown>[] = [];
  let name = fileName.replace(/\.json$/i, '');
  let description = '';

  if (Array.isArray(data)) {
    rawEntries = data.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
  } else {
    const obj = data as Record<string, unknown>;

    // 兼容角色卡 V2/V3 内嵌的 character_book
    const bookSource =
      obj.data && typeof obj.data === 'object' && (obj.data as Record<string, unknown>).character_book
        ? ((obj.data as Record<string, unknown>).character_book as Record<string, unknown>)
        : obj.character_book && typeof obj.character_book === 'object'
          ? (obj.character_book as Record<string, unknown>)
          : obj;

    if (typeof bookSource.name === 'string' && bookSource.name.trim()) {
      name = bookSource.name.trim();
    }
    if (typeof bookSource.description === 'string') {
      description = bookSource.description.trim();
    }

    const entriesField = bookSource.entries;
    if (Array.isArray(entriesField)) {
      rawEntries = entriesField.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    } else if (entriesField && typeof entriesField === 'object') {
      rawEntries = Object.values(entriesField).filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
      );
    } else {
      throw new Error('未在 JSON 中找到 entries 字段（支持标准世界书或角色卡内嵌世界书）');
    }
  }

  const entries = rawEntries
    .map((raw, idx) => normalizeEntry(raw, idx))
    .sort((a, b) => a.order - b.order);

  const totalTokensApprox = entries.reduce((sum, e) => sum + estimateTokens(e.content), 0);

  return {
    fileName,
    name,
    description,
    entries,
    totalTokensApprox,
  };
}
