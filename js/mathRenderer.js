/**
 * Mixed Chinese/English prose + Markdown (code blocks, inline code, tables, lists)
 * + LaTeX math renderer powered by KaTeX.
 *
 * CRITICAL: Protects fenced code blocks (```...```) and inline code (`...`) BEFORE
 * splitting $...$ / $$...$$ math so R/Stan `$` operators (e.g. `df$Mean`) never
 * trigger accidental KaTeX parsing!
 */

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderKatexExpr(expr, displayMode) {
  if (typeof window !== 'undefined' && window.katex) {
    try {
      return window.katex.renderToString(expr.trim(), {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        macros: {
          '\\oiint': '\\iint',
          '\\d': '\\mathrm{d}'
        }
      });
    } catch (err) {
      console.warn('KaTeX render fallback:', err, expr);
    }
  }
  const cls = displayMode ? 'math-fallback-block' : 'math-fallback-inline';
  return `<span class="${cls}">${escapeHtml(expr)}</span>`;
}

function extractMarkdownTables(text, renderCell) {
  const lines = text.split('\n');
  const out = [];
  const tables = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const next = lines[i + 1];
    const isTableHeader =
      line &&
      line.includes('|') &&
      next &&
      /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(next);

    if (isTableHeader) {
      const parseRow = r =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map(c => c.trim());

      const headers = parseRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(parseRow(lines[i]));
        i++;
      }

      const thead = `<thead><tr>${headers.map(h => `<th>${renderCell(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map(row => `<tr>${headers.map((_, ci) => `<td>${renderCell(row[ci] ?? '')}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      const idx = tables.length;
      tables.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`);
      out.push(`\uE006TBL_${idx}\uE007`);
    } else {
      out.push(line);
      i++;
    }
  }

  return { text: out.join('\n'), tables };
}

function renderInlineAndMath(segment) {
  const BOLD_OPEN = '\uE000BOLD_OPEN\uE001';
  const BOLD_CLOSE = '\uE000BOLD_CLOSE\uE001';

  // Protect inline `code` spans before splitting $...$ math (important for R syntax like df$Mean)
  const inlineCodes = [];
  let prepped = String(segment || '').replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(`<code class="inline-code">${escapeHtml(code)}</code>`);
    return `\uE002ICODE_${idx}\uE003`;
  });

  prepped = prepped.replace(/\*\*([^\n]+?)\*\*/g, `${BOLD_OPEN}$1${BOLD_CLOSE}`);

  const tokenRegex = /(\$\$[\s\S]*?\$\$|\$(?!\$)[\s\S]*?\$)/g;
  const parts = prepped.split(tokenRegex);

  let html = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;

    if (i % 2 === 1) {
      if (part.startsWith('$$') && part.endsWith('$$')) {
        const inner = part.slice(2, -2);
        html += `<div class="math-display">${renderKatexExpr(inner, true)}</div>`;
      } else {
        const inner = part.slice(1, -1);
        html += `<span class="math-inline">${renderKatexExpr(inner, false)}</span>`;
      }
    } else {
      const lines = part.split('\n');
      const formattedLines = lines.map(line => {
        // Leave already-rendered table HTML untouched
        if (line.startsWith('<div class="md-table-wrap">')) return line;
        // Subheadings (### or ####)
        const hMatch = line.match(/^#{3,4}\s+(.+)$/);
        if (hMatch) {
          let hEsc = escapeHtml(hMatch[1])
            .replaceAll(BOLD_OPEN, '<strong>')
            .replaceAll(BOLD_CLOSE, '</strong>');
          return `<div class="md-subheading">${hEsc}</div>`;
        }
        let escaped = escapeHtml(line);
        escaped = escaped
          .replaceAll(BOLD_OPEN, '<strong>')
          .replaceAll(BOLD_CLOSE, '</strong>');
        return escaped;
      });
      html += formattedLines.join('<br>');
    }
  }

  // Restore protected inline code spans
  html = html.replace(/\uE002ICODE_(\d+)\uE003/g, (_, idx) => inlineCodes[Number(idx)] || '');

  // Clean up superfluous <br> immediately before/after block elements
  html = html
    .replace(/(<br>\s*)+<div class="math-display">/g, '<div class="math-display">')
    .replace(/<\/div>(\s*<br>)+/g, '</div>')
    .replace(/(<br>\s*)+<div class="md-table-wrap">/g, '<div class="md-table-wrap">')
    .replace(/(<br>\s*)+<div class="md-subheading">/g, '<div class="md-subheading">')
    .replace(/^(<br>\s*)+/, '')
    .replace(/(<br>\s*)+$/, '');

  return html;
}

/**
 * Convert mixed text + fenced code + markdown tables + $...$ / $$...$$ into clean HTML string.
 * @param {string} text
 * @returns {string} HTML
 */
export function renderMathHTML(text) {
  if (!text) return '';
  const normalized = String(text).replace(/\r\n/g, '\n').trim();

  // Step 1: Extract fenced code blocks (```lang\n...\n```) BEFORE any math/table parsing
  const codeBlocks = [];
  const masked = normalized.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const langLabel = lang ? `<span class="code-lang-tag">${escapeHtml(lang)}</span>` : '';
    const cleanedCode = code.replace(/\n$/, '');
    codeBlocks.push(
      `<div class="code-block-wrap">${langLabel}<pre class="code-block"><code>${escapeHtml(cleanedCode)}</code></pre></div>`
    );
    return `\n\uE004CBLOCK_${idx}\uE005\n`;
  });

  // Step 2: Split around code-block placeholders so tables & math render cleanly in prose chunks
  const chunks = masked.split(/(\uE004CBLOCK_\d+\uE005)/g);
  let html = '';
  for (const chunk of chunks) {
    if (!chunk) continue;
    const cbMatch = chunk.match(/^\uE004CBLOCK_(\d+)\uE005$/);
    if (cbMatch) {
      html += codeBlocks[Number(cbMatch[1])] || '';
    } else {
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      // Extract markdown tables FIRST and protect rendered table HTML (including multiline KaTeX SVGs!) from <br> splitting
      const { text: withoutTables, tables } = extractMarkdownTables(trimmed, cell => renderInlineAndMath(cell));
      const subChunks = withoutTables.split(/(\uE006TBL_\d+\uE007)/g);
      for (const sc of subChunks) {
        if (!sc) continue;
        const tm = sc.match(/^\uE006TBL_(\d+)\uE007$/);
        if (tm) {
          html += tables[Number(tm[1])] || '';
        } else {
          const rendered = renderInlineAndMath(sc);
          if (rendered) html += rendered;
        }
      }
    }
  }

  return html;
}
