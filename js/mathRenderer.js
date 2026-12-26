/**
 * Mixed Chinese prose + LaTeX math renderer powered by KaTeX.
 * Safely splits $$...$$ (display math) and $...$ (inline math), escapes HTML outside math,
 * preserves clean paragraph breaks, and renders every formula crisply with KaTeX.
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
 * Convert mixed text + $...$ / $$...$$ into clean HTML string.
 * @param {string} text
 * @returns {string} HTML
 */
export function renderMathHTML(text) {
  if (!text) return '';
  // Normalize **bold** spans safely even when they contain inline $...$ math!
  const BOLD_OPEN = '\uE000BOLD_OPEN\uE001';
  const BOLD_CLOSE = '\uE000BOLD_CLOSE\uE001';
  const normalized = String(text)
    .replace(/\r\n/g, '\n')
    .trim()
    .replace(/\*\*([^\n]+?)\*\*/g, `${BOLD_OPEN}$1${BOLD_CLOSE}`);

  const tokenRegex = /(\$\$[\s\S]*?\$\$|\$(?!\$)[\s\S]*?\$)/g;
  const parts = normalized.split(tokenRegex);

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
        let escaped = escapeHtml(line);
        escaped = escaped
          .replaceAll(BOLD_OPEN, '<strong>')
          .replaceAll(BOLD_CLOSE, '</strong>');
        return escaped;
      });
      html += formattedLines.join('<br>');
    }
  }

  // Clean up superfluous <br> immediately before/after display math divs
  html = html
    .replace(/(<br>\s*)+<div class="math-display">/g, '<div class="math-display">')
    .replace(/<\/div>(\s*<br>)+/g, '</div>')
    .replace(/^(<br>\s*)+/, '')
    .replace(/(<br>\s*)+$/, '');

  return html;
}
