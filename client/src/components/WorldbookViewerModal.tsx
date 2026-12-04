import React, {
  useState,
  useMemo,
  useDeferredValue,
  useRef,
  useEffect,
  useCallback,
} from 'react';
import {
  parseWorldbookJson,
  getPositionLabel,
  estimateTokens,
  type ParsedWorldbook,
  type ParsedWorldbookEntry,
} from '../utils/worldbookParser';

interface WorldbookViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type FilterKind = 'all' | 'enabled' | 'disabled' | 'constant' | 'selective';

const ITEM_HEIGHT = 76;
const OVERSCAN = 6;

const WorldbookViewerModal: React.FC<WorldbookViewerModalProps> = ({ isOpen, onClose }) => {
  const [worldbook, setWorldbook] = useState<ParsedWorldbook | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [filterKind, setFilterKind] = useState<FilterKind>('all');
  const [selectedUid, setSelectedUid] = useState<string | number | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copied, setCopied] = useState(false);

  // 虚拟列表滚动状态
  const listContainerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(500);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((file: File) => {
    setParseError(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = String(e.target?.result ?? '');
        const parsed = parseWorldbookJson(text, file.name);
        setWorldbook(parsed);
        setSelectedUid(parsed.entries[0]?.uid ?? null);
        setSearchQuery('');
        setFilterKind('all');
        setShowRawJson(false);
        setScrollTop(0);
        if (listContainerRef.current) {
          listContainerRef.current.scrollTop = 0;
        }
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'JSON 解析失败');
      }
    };
    reader.onerror = () => {
      setParseError('读取文件失败，请重试');
    };
    reader.readAsText(file, 'utf-8');
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  // 统计信息
  const stats = useMemo(() => {
    if (!worldbook) return { total: 0, enabled: 0, constant: 0, selective: 0 };
    let enabled = 0;
    let constant = 0;
    let selective = 0;
    for (const e of worldbook.entries) {
      if (e.enabled) enabled++;
      if (e.constant) constant++;
      else selective++;
    }
    return { total: worldbook.entries.length, enabled, constant, selective };
  }, [worldbook]);

  // 过滤后的条目
  const filteredEntries = useMemo(() => {
    if (!worldbook) return [];
    const q = deferredQuery.trim().toLowerCase();
    return worldbook.entries.filter((entry) => {
      if (filterKind === 'enabled' && !entry.enabled) return false;
      if (filterKind === 'disabled' && entry.enabled) return false;
      if (filterKind === 'constant' && !entry.constant) return false;
      if (filterKind === 'selective' && entry.constant) return false;

      if (!q) return true;
      if (entry.comment.toLowerCase().includes(q)) return true;
      if (entry.content.toLowerCase().includes(q)) return true;
      if (entry.keys.some((k) => k.toLowerCase().includes(q))) return true;
      if (entry.secondaryKeys.some((k) => k.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [worldbook, deferredQuery, filterKind]);

  // 当前选中的条目
  const selectedEntry: ParsedWorldbookEntry | null = useMemo(() => {
    if (filteredEntries.length === 0) return null;
    const found = filteredEntries.find((e) => e.uid === selectedUid);
    return found ?? filteredEntries[0];
  }, [filteredEntries, selectedUid]);

  // 监听容器高度用于虚拟列表
  useEffect(() => {
    if (!isOpen) return;
    const el = listContainerRef.current;
    if (!el) return;
    const updateHeight = () => setContainerHeight(el.clientHeight || 500);
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, worldbook]);

  // 键盘快捷键：Esc 关闭，上下键切换条目
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (!filteredEntries.length) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = filteredEntries.findIndex((item) => item.uid === selectedEntry?.uid);
        const nextIdx =
          e.key === 'ArrowDown'
            ? Math.min(filteredEntries.length - 1, curIdx + 1)
            : Math.max(0, curIdx - 1);
        const nextEntry = filteredEntries[nextIdx];
        if (nextEntry) {
          setSelectedUid(nextEntry.uid);
          const el = listContainerRef.current;
          if (el) {
            const top = nextIdx * ITEM_HEIGHT;
            const bottom = top + ITEM_HEIGHT;
            if (top < el.scrollTop) el.scrollTop = top;
            else if (bottom > el.scrollTop + el.clientHeight) {
              el.scrollTop = bottom - el.clientHeight;
            }
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, filteredEntries, selectedEntry]);

  if (!isOpen) return null;

  // 虚拟列表计算
  const totalHeight = filteredEntries.length * ITEM_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(containerHeight / ITEM_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(filteredEntries.length, startIndex + visibleCount);
  const visibleEntries = filteredEntries.slice(startIndex, endIndex);

  const handleCopyContent = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-6xl h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        {/* 隐藏的文件选择器 */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = '';
          }}
        />

        {/* 拖拽遮罩 */}
        {isDragging && (
          <div className="absolute inset-0 z-50 bg-emerald-500/15 backdrop-blur-xs border-2 border-dashed border-emerald-500 rounded-2xl flex flex-col items-center justify-center pointer-events-none">
            <div className="text-4xl mb-2">📥</div>
            <p className="text-base font-bold text-emerald-700 dark:text-emerald-300">
              松开鼠标即可导入世界书 JSON
            </p>
          </div>
        )}

        {/* 顶部栏 */}
        <div className="shrink-0 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-lg shrink-0">
              📖
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {worldbook ? worldbook.name : '世界书 JSON 条目浏览器'}
                </h2>
                {worldbook && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70 shrink-0">
                    {stats.total} 条目 · ~{worldbook.totalTokensApprox.toLocaleString()} Tokens
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {worldbook
                  ? `文件: ${worldbook.fileName}${worldbook.description ? ` — ${worldbook.description}` : ''}`
                  : '支持 SillyTavern 世界书 JSON 或角色卡内嵌 Lorebook，支持拖拽导入'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold
                         bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer"
            >
              <span>📂</span>
              <span>{worldbook ? '导入其他 JSON' : '选择 JSON 文件'}</span>
            </button>
            <button
              onClick={onClose}
              title="关闭 (Esc)"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 错误提示 */}
        {parseError && (
          <div className="mx-5 mt-3 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center justify-between">
            <span>❌ {parseError}</span>
            <button onClick={() => setParseError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">
              ✕
            </button>
          </div>
        )}

        {/* 主体区域 */}
        {!worldbook ? (
          /* 空状态：拖拽上传引导 */
          <div className="flex-1 flex items-center justify-center p-6">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-full max-w-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 rounded-2xl p-10 text-center cursor-pointer transition-all bg-slate-50/50 dark:bg-slate-800/30 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 group"
            >
              <div className="text-5xl mb-4 group-hover:scale-110 transition-transform">📚</div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-1.5">
                拖拽世界书 JSON 到此处，或点击选择文件
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                完全在本地浏览器解析，高性能虚拟列表渲染，支持上千条世界书瞬间检索与详情预览
              </p>
            </div>
          </div>
        ) : (
          /* Master-Detail 左右分栏 */
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* 左侧：搜索 + 筛选 + 虚拟列表 */}
            <div className="w-80 sm:w-96 shrink-0 border-r border-slate-200 dark:border-slate-800 flex flex-col bg-slate-50/40 dark:bg-slate-900/50">
              {/* 搜索与筛选 */}
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setScrollTop(0);
                      if (listContainerRef.current) listContainerRef.current.scrollTop = 0;
                    }}
                    placeholder="搜索标题、关键词或正文内容..."
                    className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* 筛选胶囊 */}
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['all', `全部 (${stats.total})`],
                      ['enabled', `启用 (${stats.enabled})`],
                      ['constant', `🔵 蓝灯 (${stats.constant})`],
                      ['selective', `🟢 绿灯 (${stats.selective})`],
                      ['disabled', `禁用 (${stats.total - stats.enabled})`],
                    ] as [FilterKind, string][]
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      onClick={() => {
                        setFilterKind(kind);
                        setScrollTop(0);
                        if (listContainerRef.current) listContainerRef.current.scrollTop = 0;
                      }}
                      className={`px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                        filterKind === kind
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 虚拟滚动列表 */}
              <div
                ref={listContainerRef}
                onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
                className="flex-1 overflow-y-auto relative"
              >
                {filteredEntries.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400 dark:text-slate-500">
                    没有匹配的条目
                  </div>
                ) : (
                  <div style={{ height: totalHeight, position: 'relative' }}>
                    {visibleEntries.map((entry, idx) => {
                      const realIndex = startIndex + idx;
                      const isSelected = selectedEntry?.uid === entry.uid;
                      return (
                        <div
                          key={`${entry.uid}-${realIndex}`}
                          onClick={() => setSelectedUid(entry.uid)}
                          style={{
                            position: 'absolute',
                            top: realIndex * ITEM_HEIGHT,
                            left: 0,
                            right: 0,
                            height: ITEM_HEIGHT,
                          }}
                          className={`px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800/80 cursor-pointer transition-colors flex flex-col justify-between ${
                            isSelected
                              ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-l-3 border-l-emerald-500'
                              : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                          } ${!entry.enabled ? 'opacity-55' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs shrink-0" title={entry.constant ? '常驻蓝灯' : '关键词绿灯'}>
                                {entry.constant ? '🔵' : '🟢'}
                              </span>
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                {entry.comment || `未命名条目 #${entry.uid}`}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                              #{entry.order}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="truncate">
                              {entry.keys.length > 0
                                ? `🔑 ${entry.keys.slice(0, 3).join(', ')}${entry.keys.length > 3 ? ` +${entry.keys.length - 3}` : ''}`
                                : entry.constant
                                  ? '常驻激活（无需关键词）'
                                  : '无关键词'}
                            </span>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {entry.content.length} 字
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 右侧：条目详细内容 */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-white dark:bg-slate-900">
              {!selectedEntry ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-400">
                  请在左侧选择一个条目查看详情
                </div>
              ) : (
                <div className="max-w-3xl mx-auto space-y-5">
                  {/* 标题与状态栏 */}
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-lg">{selectedEntry.constant ? '🔵' : '🟢'}</span>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                          {selectedEntry.comment || `未命名条目 #${selectedEntry.uid}`}
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            selectedEntry.enabled
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {selectedEntry.enabled ? '已启用' : '已禁用'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 font-mono">
                        UID: {String(selectedEntry.uid)} · Order: {selectedEntry.order} · 约{' '}
                        {estimateTokens(selectedEntry.content)} Tokens ({selectedEntry.content.length} 字符)
                      </p>
                    </div>

                    <button
                      onClick={() => setShowRawJson((v) => !v)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {showRawJson ? '📄 查看格式化详情' : '{ } 查看原始 JSON'}
                    </button>
                  </div>

                  {showRawJson ? (
                    <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed border border-slate-800">
                      {JSON.stringify(selectedEntry.raw, null, 2)}
                    </pre>
                  ) : (
                    <>
                      {/* 关键词区域 */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            主触发关键词 (Keys)
                          </div>
                          {selectedEntry.keys.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {selectedEntry.keys.map((k, i) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 rounded-lg text-xs font-medium bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60"
                                >
                                  {k}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">无主关键词</span>
                          )}
                        </div>

                        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
                            次要过滤关键词 (Secondary Keys)
                          </div>
                          {selectedEntry.secondaryKeys.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {selectedEntry.secondaryKeys.map((k, i) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 rounded-lg text-xs font-medium bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/60"
                                >
                                  {k}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">无次要关键词</span>
                          )}
                        </div>
                      </div>

                      {/* 属性参数网格 */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                          <div className="text-[10px] text-slate-400 mb-0.5">注入位置</div>
                          <div className="font-semibold text-slate-700 dark:text-slate-200 truncate" title={getPositionLabel(selectedEntry.position)}>
                            {getPositionLabel(selectedEntry.position)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                          <div className="text-[10px] text-slate-400 mb-0.5">注入深度 / 概率</div>
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            Depth: {selectedEntry.depth ?? 4} · {selectedEntry.probability ?? 100}%
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                          <div className="text-[10px] text-slate-400 mb-0.5">递归控制</div>
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            {selectedEntry.preventRecursion
                              ? '禁止递归'
                              : selectedEntry.excludeRecursion
                                ? '不可被递归'
                                : '允许递归'}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                          <div className="text-[10px] text-slate-400 mb-0.5">分组 / 粘性</div>
                          <div className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {selectedEntry.group || '无分组'} · Sticky {selectedEntry.sticky ?? 0}
                          </div>
                        </div>
                      </div>

                      {/* 正文内容 */}
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-slate-50/60 dark:bg-slate-800/40">
                        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between bg-slate-100/70 dark:bg-slate-800/80">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                            📝 条目正文内容 (Content)
                          </span>
                          <button
                            onClick={() => handleCopyContent(selectedEntry.content)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 transition-colors cursor-pointer"
                          >
                            {copied ? '✅ 已复制' : '📋 复制正文'}
                          </button>
                        </div>
                        <div className="p-4 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words leading-relaxed font-sans">
                          {selectedEntry.content || (
                            <span className="text-slate-400 italic">（此条目正文为空）</span>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default WorldbookViewerModal;
