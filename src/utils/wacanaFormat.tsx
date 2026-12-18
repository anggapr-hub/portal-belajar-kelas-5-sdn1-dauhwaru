import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Eye, Italic } from 'lucide-react';

export type WacanaAlign = 'left' | 'center' | 'right';

const HAS_WACANA_HTML_RE = /<\/?(?:p|div|br|b|strong|i|em|span|u|h[1-6]|blockquote)\b[^>]*>/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeAlignValue(raw?: string | null): WacanaAlign | '' {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'center' || val === 'middle') return 'center';
  if (val === 'right') return 'right';
  if (val === 'left') return 'left';
  return '';
}

function extractElementAlign(el: HTMLElement): WacanaAlign | '' {
  const styleAlign = normalizeAlignValue(el.style?.textAlign);
  if (styleAlign) return styleAlign;
  const dataAlign = normalizeAlignValue(el.getAttribute('data-align'));
  if (dataAlign) return dataAlign;
  const attrAlign = normalizeAlignValue(el.getAttribute('align'));
  if (attrAlign) return attrAlign;
  return '';
}

function serializeCleanNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  // Strip unsafe/unsupported tags completely
  if (
    tag === 'script' ||
    tag === 'style' ||
    tag === 'iframe' ||
    tag === 'object' ||
    tag === 'embed' ||
    tag === 'svg' ||
    tag === 'noscript'
  ) {
    return '';
  }

  if (tag === 'br') {
    return '<br>';
  }

  const childHtml = Array.from(el.childNodes).map(serializeCleanNode).join('');

  if (tag === 'b' || tag === 'strong') {
    return childHtml ? `<strong>${childHtml}</strong>` : '';
  }
  if (tag === 'i' || tag === 'em') {
    return childHtml ? `<em>${childHtml}</em>` : '';
  }

  if (tag === 'span') {
    let wrapped = childHtml;
    if (!wrapped) return '';
    const fw = String(el.style?.fontWeight || '').trim().toLowerCase();
    const fs = String(el.style?.fontStyle || '').trim().toLowerCase();
    if (fw === 'bold' || fw === 'bolder' || (Number(fw) >= 600 && !Number.isNaN(Number(fw)))) {
      wrapped = `<strong>${wrapped}</strong>`;
    }
    if (fs === 'italic') {
      wrapped = `<em>${wrapped}</em>`;
    }
    return wrapped;
  }

  if (
    tag === 'div' ||
    tag === 'p' ||
    tag === 'blockquote' ||
    tag === 'li' ||
    /^h[1-6]$/.test(tag)
  ) {
    const align = extractElementAlign(el);
    const inner = childHtml || '<br>';
    if (align === 'center' || align === 'right') {
      return `<div style="text-align:${align}">${inner}</div>`;
    }
    if (align === 'left') {
      return `<div style="text-align:left">${inner}</div>`;
    }
    return `<div>${inner}</div>`;
  }

  return childHtml;
}

export function isWacanaEmpty(raw?: string): boolean {
  const s = String(raw || '');
  if (!s.trim()) return true;
  if (!HAS_WACANA_HTML_RE.test(s)) {
    return s.trim().length === 0;
  }
  if (typeof DOMParser === 'undefined') {
    return s.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length === 0;
  }
  try {
    const doc = new DOMParser().parseFromString(s, 'text/html');
    const txt = (doc.body.textContent || '').replace(/\u00a0/g, ' ').trim();
    return txt.length === 0;
  } catch {
    return s.replace(/<[^>]*>/g, '').trim().length === 0;
  }
}

export function sanitizeWacanaHtml(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (!HAS_WACANA_HTML_RE.test(s)) {
    return s;
  }
  if (typeof DOMParser === 'undefined') {
    return s;
  }
  try {
    const doc = new DOMParser().parseFromString(s, 'text/html');
    const txt = (doc.body.textContent || '').replace(/\u00a0/g, ' ').trim();
    if (!txt) return '';
    return Array.from(doc.body.childNodes).map(serializeCleanNode).join('').trim();
  } catch {
    return s;
  }
}

export function wacanaToEditorHtml(raw?: string): string {
  const clean = sanitizeWacanaHtml(raw);
  if (!clean) return '';
  if (HAS_WACANA_HTML_RE.test(clean)) {
    return clean;
  }
  // Convert plain-text newlines into independent <div> blocks so block alignment works per paragraph
  return clean
    .split(/\r?\n/)
    .map((line) => (line.trim() === '' ? '<div><br></div>' : `<div>${escapeHtml(line)}</div>`))
    .join('');
}

function alignToClass(align: WacanaAlign | ''): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

function renderCleanDomNode(node: Node, keyPrefix: string): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (
    tag === 'script' ||
    tag === 'style' ||
    tag === 'iframe' ||
    tag === 'object' ||
    tag === 'embed' ||
    tag === 'svg' ||
    tag === 'noscript'
  ) {
    return null;
  }

  if (tag === 'br') {
    return <br key={keyPrefix} />;
  }

  const children = Array.from(el.childNodes)
    .map((child, idx) => renderCleanDomNode(child, `${keyPrefix}-${idx}`))
    .filter((c) => c !== null && c !== '');

  if (tag === 'b' || tag === 'strong') {
    return (
      <strong key={keyPrefix} className="font-bold">
        {children}
      </strong>
    );
  }
  if (tag === 'i' || tag === 'em') {
    return (
      <em key={keyPrefix} className="italic">
        {children}
      </em>
    );
  }

  if (tag === 'span') {
    let content: React.ReactNode = <React.Fragment key={keyPrefix}>{children}</React.Fragment>;
    const fw = String(el.style?.fontWeight || '').trim().toLowerCase();
    const fs = String(el.style?.fontStyle || '').trim().toLowerCase();
    if (fs === 'italic') {
      content = <em className="italic">{content}</em>;
    }
    if (fw === 'bold' || fw === 'bolder' || (Number(fw) >= 600 && !Number.isNaN(Number(fw)))) {
      content = <strong className="font-bold">{content}</strong>;
    }
    return content;
  }

  if (
    tag === 'div' ||
    tag === 'p' ||
    tag === 'blockquote' ||
    tag === 'li' ||
    /^h[1-6]$/.test(tag)
  ) {
    const align = extractElementAlign(el);
    const hasOnlyBr =
      el.childNodes.length === 1 &&
      el.childNodes[0].nodeType === Node.ELEMENT_NODE &&
      (el.childNodes[0] as HTMLElement).tagName.toLowerCase() === 'br';
    if (children.length === 0 || hasOnlyBr) {
      return <div key={keyPrefix} className="h-2.5" aria-hidden="true" />;
    }
    return (
      <div key={keyPrefix} className={alignToClass(align)}>
        {children}
      </div>
    );
  }

  return <React.Fragment key={keyPrefix}>{children}</React.Fragment>;
}

export const FormattedWacana: React.FC<{ content?: string; className?: string }> = ({
  content,
  className = '',
}) => {
  if (!content || isWacanaEmpty(content)) return null;

  const clean = sanitizeWacanaHtml(content);
  if (!clean) return null;

  if (!HAS_WACANA_HTML_RE.test(clean) || typeof DOMParser === 'undefined') {
    return (
      <div className={`whitespace-pre-line text-left ${className}`}>
        {clean}
      </div>
    );
  }

  try {
    const doc = new DOMParser().parseFromString(clean, 'text/html');
    const nodes = Array.from(doc.body.childNodes)
      .map((node, idx) => renderCleanDomNode(node, `w-${idx}`))
      .filter((n) => n !== null && n !== '');

    return <div className={`space-y-1.5 ${className}`}>{nodes}</div>;
  } catch {
    return <div className={`whitespace-pre-line text-left ${className}`}>{clean}</div>;
  }
};

interface WacanaRichEditorProps {
  value: string;
  editorResetKey: string;
  onChange: (nextHtml: string) => void;
  placeholder?: string;
}

export const WacanaRichEditor: React.FC<WacanaRichEditorProps> = ({
  value,
  editorResetKey,
  onChange,
  placeholder = 'Tempel wacana/bacaan panjang di sini agar tetap terikat pada soal ini meskipun urutan soal diacak...',
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [activeState, setActiveState] = useState<{
    bold: boolean;
    italic: boolean;
    align: WacanaAlign;
  }>({
    bold: false,
    italic: false,
    align: 'left',
  });

  // Sync external value into DOM only when switching/resetting item or when cleared externally
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const nextHtml = wacanaToEditorHtml(value);
    if (el.innerHTML !== nextHtml) {
      el.innerHTML = nextHtml;
    }
    savedRangeRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorResetKey]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (!value && el.innerHTML !== '') {
      el.innerHTML = '';
      savedRangeRef.current = null;
    }
  }, [value]);

  const refreshToolbarState = useCallback(() => {
    const el = editorRef.current;
    if (!el || typeof document === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const anchor = sel.anchorNode;
    if (!anchor || !el.contains(anchor)) return;

    savedRangeRef.current = sel.getRangeAt(0).cloneRange();

    let align: WacanaAlign = 'left';
    try {
      if (document.queryCommandState('justifyCenter')) align = 'center';
      else if (document.queryCommandState('justifyRight')) align = 'right';
      else align = 'left';
    } catch {
      align = 'left';
    }

    let bold = false;
    let italic = false;
    try {
      bold = Boolean(document.queryCommandState('bold'));
      italic = Boolean(document.queryCommandState('italic'));
    } catch {
      // Ignore unsupported queryCommandState
    }

    setActiveState({ bold, italic, align });
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => refreshToolbarState();
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [refreshToolbarState]);

  const emitCleanedValue = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeWacanaHtml(el.innerHTML);
    onChange(cleaned);
    refreshToolbarState();
  }, [onChange, refreshToolbarState]);

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
      return;
    }
    if (sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  const applyFormatCommand = (cmd: 'bold' | 'italic') => {
    restoreSelection();
    try {
      document.execCommand(cmd, false);
    } catch {
      // Fallback ignored
    }
    emitCleanedValue();
  };

  const applyAlignCommand = (align: WacanaAlign) => {
    const el = editorRef.current;
    if (!el) return;
    restoreSelection();

    const sel = window.getSelection();
    const hasNonCollapsedSelection = Boolean(sel && !sel.isCollapsed);

    // Ensure bare text lines inside editor are wrapped in block elements before aligning
    if (el.innerHTML && !/<(?:div|p)\b/i.test(el.innerHTML)) {
      const html = wacanaToEditorHtml(el.innerHTML);
      if (html) {
        el.innerHTML = html;
      }
    }

    const cmd =
      align === 'center'
        ? 'justifyCenter'
        : align === 'right'
        ? 'justifyRight'
        : 'justifyLeft';

    try {
      if (!hasNonCollapsedSelection && el.childNodes.length <= 1) {
        const range = document.createRange();
        range.selectNodeContents(el);
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand(cmd, false);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);
      } else {
        document.execCommand(cmd, false);
      }
    } catch {
      // Fallback: set alignment on block children directly
      Array.from(el.children).forEach((child) => {
        (child as HTMLElement).style.textAlign = align;
      });
    }

    setActiveState((prev) => ({ ...prev, align }));
    emitCleanedValue();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const htmlData = e.clipboardData.getData('text/html');
    const plainData = e.clipboardData.getData('text/plain');
    const sanitized = htmlData ? sanitizeWacanaHtml(htmlData) : '';
    const toInsert =
      sanitized && !isWacanaEmpty(sanitized)
        ? sanitized
        : wacanaToEditorHtml(plainData);
    try {
      document.execCommand('insertHTML', false, toInsert);
    } catch {
      document.execCommand('insertText', false, plainData);
    }
    emitCleanedValue();
  };

  const isEmpty = isWacanaEmpty(value);

  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden focus-within:border-violet-500 focus-within:bg-white transition-colors">
        {/* Compact Formatting Toolbar */}
        <div className="px-2.5 py-1.5 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('bold')}
              aria-label="Tebal (Bold)"
              title="Tebal (Bold)"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold border transition-colors ${
                activeState.bold
                  ? 'bg-violet-100 text-violet-900 border-violet-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
              <span>Tebal</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('italic')}
              aria-label="Miring (Italic)"
              title="Miring (Italic)"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold italic border transition-colors ${
                activeState.italic
                  ? 'bg-violet-100 text-violet-900 border-violet-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
              <span>Miring</span>
            </button>

            <span className="w-px h-4 bg-slate-300 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyAlignCommand('left')}
              aria-label="Rata Kiri"
              title="Rata Kiri"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border transition-colors ${
                activeState.align === 'left'
                  ? 'bg-violet-100 text-violet-900 border-violet-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kiri</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyAlignCommand('center')}
              aria-label="Rata Tengah"
              title="Rata Tengah"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border transition-colors ${
                activeState.align === 'center'
                  ? 'bg-violet-100 text-violet-900 border-violet-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <AlignCenter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tengah</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyAlignCommand('right')}
              aria-label="Rata Kanan"
              title="Rata Kanan"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border transition-colors ${
                activeState.align === 'right'
                  ? 'bg-violet-100 text-violet-900 border-violet-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <AlignRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kanan</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold border transition-colors ${
              showPreview
                ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>{showPreview ? 'Tutup Pratinjau' : 'Pratinjau'}</span>
          </button>
        </div>

        {/* Rich Text Editable Area */}
        <div className="relative">
          {isEmpty && (
            <div className="pointer-events-none absolute inset-0 px-3 py-2 text-sm text-slate-400 select-none">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Teks Bacaan / Wacana (Opsional)"
            onInput={emitCleanedValue}
            onBlur={emitCleanedValue}
            onKeyUp={refreshToolbarState}
            onMouseUp={refreshToolbarState}
            onPaste={handlePaste}
            className="min-h-[88px] max-h-60 overflow-y-auto px-3 py-2 text-sm text-slate-900 leading-relaxed focus:outline-none space-y-1"
          />
        </div>
      </div>

      {showPreview && !isEmpty && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 overflow-hidden">
          <div className="px-3 py-1.5 bg-indigo-100/70 border-b border-indigo-200/80 text-[11px] font-bold text-indigo-900">
            Pratinjau Tampilan Wacana di Kartu Soal Siswa
          </div>
          <div className="p-3 text-sm text-slate-800 leading-relaxed">
            <FormattedWacana content={value} />
          </div>
        </div>
      )}
    </div>
  );
};
