/**
 * Mixed Chinese/English prose + Markdown (code blocks, inline code, tables, blockquotes, subheadings, lists)
 * + LaTeX math renderer powered by KaTeX.
 *
 * CRITICAL:
 * - Protects fenced code blocks (```...```) and inline code (`...`) BEFORE splitting $...$ / $$...$$ math
 *   so R/Stan `$` operators (e.g. `df$Mean`) never trigger accidental KaTeX parsing.
 * - Splits Markdown table rows ONLY on `|` outside `$...$` math and `` `...` `` inline code so
 *   expressions like `$u|_{\partial\Omega}$` or `$|\nabla u|^2$` never break table columns!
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

/**
 * Split a Markdown table row by unescaped `|` characters that lie OUTSIDE `$...$` math and inline code.
 */
function splitTableRow(row) {
  const trimmed = String(row || '').trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  let inMath = false;
  let inCode = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    const prev = i > 0 ? trimmed[i - 1] : '';

    if (ch === '`' && !inMath) {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === '$' && !inCode && prev !== '\\') {
      if (trimmed[i + 1] === '$') {
        cur += '$$';
        i++;
        continue;
      }
      inMath = !inMath;
      cur += ch;
      continue;
    }
    if (ch === '\\' && trimmed[i + 1] === '|' && !inMath && !inCode) {
      cur += '|';
      i++;
      continue;
    }
    if (ch === '|' && !inMath && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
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
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitTableRow(lines[i]));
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

function extractBlockStructures(text, renderInner) {
  const lines = text.split('\n');
  const out = [];
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blockquotes: consecutive lines starting with `> `
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const idx = blocks.length;
      blocks.push(`<div class="md-blockquote">${renderInner(quoteLines.join('\n'))}</div>`);
      out.push(`\uE008BLK_${idx}\uE009`);
      continue;
    }

    // Subheadings: `### ...` or `#### ...` (supports inline $...$ math inside headings!)
    const hMatch = line.match(/^#{3,4}\s+(.+)$/);
    if (hMatch) {
      const idx = blocks.length;
      blocks.push(`<div class="md-subheading">${renderInner(hMatch[1])}</div>`);
      out.push(`\uE008BLK_${idx}\uE009`);
      i++;
      continue;
    }

    out.push(line);
    i++;
  }

  return { text: out.join('\n'), blocks };
}

function renderInlineAndMath(segment) {
  const BOLD_OPEN = '\uE000BOLD_OPEN\uE001';
  const BOLD_CLOSE = '\uE000BOLD_CLOSE\uE001';
  const BR_TOKEN = '\uE00ABREAK\uE00B';

  // Protect inline `code` spans before splitting $...$ math (important for R syntax like df$Mean)
  const inlineCodes = [];
  let prepped = String(segment || '').replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(`<code class="inline-code">${escapeHtml(code)}</code>`);
    return `\uE002ICODE_${idx}\uE003`;
  });

  // Allow intentional <br> line breaks inside Markdown tables/notes safely
  prepped = prepped.replace(/<br\s*\/?>/gi, BR_TOKEN);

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
        if (line.startsWith('<div class="md-table-wrap">')) return line;
        let escaped = escapeHtml(line);
        escaped = escaped
          .replaceAll(BOLD_OPEN, '<strong>')
          .replaceAll(BOLD_CLOSE, '</strong>')
          .replaceAll(BR_TOKEN, '<br>');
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
    .replace(/(<br>\s*)+<div class="md-blockquote">/g, '<div class="md-blockquote">')
    .replace(/^(<br>\s*)+/, '')
    .replace(/(<br>\s*)+$/, '');

  return html;
}

/**
 * Convert mixed text + fenced code + markdown tables + blockquotes + subheadings + $...$ / $$...$$ into clean HTML string.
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

  // Step 2: Split around code-block placeholders so tables, blockquotes, headings & math render cleanly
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

      // Protect multiline $$...$$ display math blocks BEFORE markdown tables/blockquotes
      // so LaTeX lines like `> 0, & y < 0 \\` inside \begin{cases} are NEVER parsed as blockquotes!
      const displayMaths = [];
      const mathSafe = trimmed.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) => {
        const idx = displayMaths.length;
        displayMaths.push(`<div class="math-display">${renderKatexExpr(expr, true)}</div>`);
        return `\n\uE00CMATH_${idx}\uE00D\n`;
      });

      // Extract markdown tables FIRST and protect rendered table HTML (including multiline KaTeX SVGs!) from <br> splitting
      const { text: withoutTables, tables } = extractMarkdownTables(mathSafe, cell => renderInlineAndMath(cell));
      // Extract blockquotes and subheadings (allowing inline math inside headings & quotes!)
      const { text: withoutBlocks, blocks } = extractBlockStructures(withoutTables, inner => renderInlineAndMath(inner));

      const subChunks = withoutBlocks.split(/(\uE006TBL_\d+\uE007|\uE008BLK_\d+\uE009|\uE00CMATH_\d+\uE00D)/g);
      for (const sc of subChunks) {
        if (!sc) continue;
        const tm = sc.match(/^\uE006TBL_(\d+)\uE007$/);
        if (tm) {
          html += tables[Number(tm[1])] || '';
          continue;
        }
        const bm = sc.match(/^\uE008BLK_(\d+)\uE009$/);
        if (bm) {
          html += blocks[Number(bm[1])] || '';
          continue;
        }
        const mm = sc.match(/^\uE00CMATH_(\d+)\uE00D$/);
        if (mm) {
          html += displayMaths[Number(mm[1])] || '';
          continue;
        }
        const rendered = renderInlineAndMath(sc);
        if (rendered) html += rendered;
      }
    }
  }

  // Final cleanup if display math placeholder left a leading/trailing <br>
  html = html
    .replace(/(<br>\s*)+<div class="math-display">/g, '<div class="math-display">')
    .replace(/<\/div>(\s*<br>)+/g, '</div>');

  return html;
}
