/**
 * Direct Client-Side A4 PDF Exporter (No window.print() dialog!)
 *
 * Supports:
 * 1. `generateDirectExamPdfBlob`:
 *    Paginated `.a4-sheet` mock exams (matching 2023秋季学期数学物理方程期末考试A + KaTeX + blue answers)
 * 2. `generatePersonalNotesPdfBlob`:
 *    Paginated `.a4-sheet` Personal Study Notebook PDFs with two selectable layouts:
 *      - `question_then_note`: 题目在上，笔记在下（一道题一道题依次输出，可选附带蓝字参考答案）
 *      - `notes_only`: 仅导出笔记（省略题干，仅保留紧凑题号与出处索引，一道题一道题输出）
 *
 * Pre-embeds all 20 local KaTeX `.woff2` @font-face declarations ONCE per session (zero 404s,
 * exact regular/italic/bold weights on every page) and always exports pure white ink-on-paper
 * regardless of Light / Eye-Care Green / Dark UI theme.
 */

import { renderPaginatedExam } from './examPreview.js?v=20261229o';
import { escapeHtml, renderMathHTML } from './mathRenderer.js?v=20261229o';

const SCRIPT_SOURCES = {
  jspdf: [
    './assets/pdf/jspdf.umd.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js'
  ],
  modernScreenshot: [
    './assets/pdf/modern-screenshot.umd.js',
    'https://cdn.jsdelivr.net/npm/modern-screenshot@4.6.0/dist/index.js'
  ]
};

const KATEX_FONT_FACES = [
  { family: 'KaTeX_AMS', style: 'normal', weight: 400, file: 'KaTeX_AMS-Regular.woff2' },
  { family: 'KaTeX_Caligraphic', style: 'normal', weight: 700, file: 'KaTeX_Caligraphic-Bold.woff2' },
  { family: 'KaTeX_Caligraphic', style: 'normal', weight: 400, file: 'KaTeX_Caligraphic-Regular.woff2' },
  { family: 'KaTeX_Fraktur', style: 'normal', weight: 700, file: 'KaTeX_Fraktur-Bold.woff2' },
  { family: 'KaTeX_Fraktur', style: 'normal', weight: 400, file: 'KaTeX_Fraktur-Regular.woff2' },
  { family: 'KaTeX_Main', style: 'normal', weight: 400, file: 'KaTeX_Main-Regular.woff2' },
  { family: 'KaTeX_Main', style: 'italic', weight: 400, file: 'KaTeX_Main-Italic.woff2' },
  { family: 'KaTeX_Main', style: 'normal', weight: 700, file: 'KaTeX_Main-Bold.woff2' },
  { family: 'KaTeX_Main', style: 'italic', weight: 700, file: 'KaTeX_Main-BoldItalic.woff2' },
  { family: 'KaTeX_Math', style: 'italic', weight: 400, file: 'KaTeX_Math-Italic.woff2' },
  { family: 'KaTeX_Math', style: 'italic', weight: 700, file: 'KaTeX_Math-BoldItalic.woff2' },
  { family: 'KaTeX_SansSerif', style: 'normal', weight: 400, file: 'KaTeX_SansSerif-Regular.woff2' },
  { family: 'KaTeX_SansSerif', style: 'italic', weight: 400, file: 'KaTeX_SansSerif-Italic.woff2' },
  { family: 'KaTeX_SansSerif', style: 'normal', weight: 700, file: 'KaTeX_SansSerif-Bold.woff2' },
  { family: 'KaTeX_Script', style: 'normal', weight: 400, file: 'KaTeX_Script-Regular.woff2' },
  { family: 'KaTeX_Size1', style: 'normal', weight: 400, file: 'KaTeX_Size1-Regular.woff2' },
  { family: 'KaTeX_Size2', style: 'normal', weight: 400, file: 'KaTeX_Size2-Regular.woff2' },
  { family: 'KaTeX_Size3', style: 'normal', weight: 400, file: 'KaTeX_Size3-Regular.woff2' },
  { family: 'KaTeX_Size4', style: 'normal', weight: 400, file: 'KaTeX_Size4-Regular.woff2' },
  { family: 'KaTeX_Typewriter', style: 'normal', weight: 400, file: 'KaTeX_Typewriter-Regular.woff2' }
];

const loadedPromises = new Map();
let cachedKatexCssPromise = null;

function loadScriptSequential(urls) {
  return new Promise((resolve, reject) => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= urls.length) {
        reject(new Error(`Failed to load PDF script: ${urls[0]}`));
        return;
      }
      const script = document.createElement('script');
      script.src = urls[idx++];
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        tryNext();
      };
      document.head.appendChild(script);
    };
    tryNext();
  });
}

async function ensurePdfLibraries() {
  if (!window.jspdf?.jsPDF) {
    if (!loadedPromises.has('jspdf')) {
      loadedPromises.set(
        'jspdf',
        loadScriptSequential(SCRIPT_SOURCES.jspdf).catch(err => {
          loadedPromises.delete('jspdf');
          throw err;
        })
      );
    }
    await loadedPromises.get('jspdf');
  }

  if (!window.modernScreenshot?.domToJpeg) {
    if (!loadedPromises.has('modernScreenshot')) {
      loadedPromises.set(
        'modernScreenshot',
        loadScriptSequential(SCRIPT_SOURCES.modernScreenshot).catch(err => {
          loadedPromises.delete('modernScreenshot');
          throw err;
        })
      );
    }
    await loadedPromises.get('modernScreenshot');
  }

  const jsPDF = window.jspdf?.jsPDF;
  const domToJpeg = window.modernScreenshot?.domToJpeg;
  if (!jsPDF || !domToJpeg) {
    throw new Error('PDF 导出组件初始化失败，请刷新页面后重试');
  }
  return { jsPDF, domToJpeg };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

async function getEmbeddedKatexFontCss() {
  if (!cachedKatexCssPromise) {
    cachedKatexCssPromise = (async () => {
      const rules = await Promise.all(
        KATEX_FONT_FACES.map(async face => {
          try {
            const res = await fetch(`./assets/katex/fonts/${face.file}`);
            if (!res.ok) return '';
            const blob = await res.blob();
            const dataUrl = await blobToDataUrl(blob);
            return `@font-face{font-family:"${face.family}";font-style:${face.style};font-weight:${face.weight};src:url("${dataUrl}") format("woff2");}`;
          } catch {
            return '';
          }
        })
      );
      return rules.filter(Boolean).join('\n');
    })().catch(err => {
      cachedKatexCssPromise = null;
      throw err;
    });
  }
  return cachedKatexCssPromise;
}

async function waitForImagesAndFonts(root) {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map(img => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise(resolve => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 4000);
      });
    })
  );
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}

async function captureSheetsToPdfBlob(sheets, meta, { jsPDF, domToJpeg, katexFontCss, onProgress }) {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  pdf.setProperties({
    title: meta.title || '模拟试卷',
    subject: meta.subject || '海德学院数学专业课程',
    creator: '海德学院数学专业课程历年真题库与智能组卷系统'
  });

  const total = sheets.length;
  for (let i = 0; i < total; i++) {
    if (typeof onProgress === 'function') {
      onProgress(i + 1, total);
    }

    const sheet = sheets[i];
    sheet.style.boxShadow = 'none';
    sheet.style.margin = '0';

    const w = sheet.offsetWidth || 794;
    const h = sheet.offsetHeight || 1123;

    const jpegDataUrl = await domToJpeg(sheet, {
      width: w,
      height: h,
      scale: 2.2,
      quality: 0.94,
      backgroundColor: '#ffffff',
      font: katexFontCss ? { cssText: katexFontCss } : { preferredFormat: 'woff2' }
    });

    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(jpegDataUrl, 'JPEG', 0, 0, 210, 297, `page_${i + 1}`, 'FAST');
  }

  return { blob: pdf.output('blob'), pageCount: total };
}

/**
 * Render an exam paper into a multi-page A4 PDF Blob completely client-side.
 */
export async function generateDirectExamPdfBlob(config, sections, showAnswers, options = {}) {
  const { onProgress } = options;
  const [{ jsPDF, domToJpeg }, katexFontCss] = await Promise.all([
    ensurePdfLibraries(),
    getEmbeddedKatexFontCss()
  ]);

  const stage = document.createElement('div');
  stage.className = 'pdf-export-stage';
  document.body.appendChild(stage);

  try {
    renderPaginatedExam(stage, config, sections, showAnswers);
    await waitForImagesAndFonts(stage);

    const sheets = Array.from(stage.querySelectorAll('.a4-sheet'));
    if (!sheets.length) {
      throw new Error('试卷页面为空，无法生成 PDF');
    }

    return await captureSheetsToPdfBlob(
      sheets,
      {
        title: `${config.title || '模拟试卷'}${showAnswers ? '（参考答案与解析）' : ''}`,
        subject: config.subject || '海德学院数学专业课程'
      },
      { jsPDF, domToJpeg, katexFontCss, onProgress }
    );
  } finally {
    stage.remove();
  }
}

/**
 * Split long markdown/math text into paragraph-level blocks so long notes or stems paginate cleanly.
 */
function splitParagraphBlocks(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];
  const rawParas = text.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  return rawParas.length ? rawParas : [text];
}

/**
 * Paginate Personal Notes items onto crisp A4 sheets using live DOM bottom-offset packing.
 */
function renderPaginatedPersonalNotes(container, { title, courseName, layout, includeAnswer, entries }) {
  container.innerHTML = '';

  const isNotesOnly = layout === 'notes_only';
  const modeLabel = isNotesOnly
    ? '仅笔记精简版'
    : includeAnswer
      ? '题目在上 · 笔记在下（含蓝字答案）'
      : '题目在上 · 笔记在下';

  const dateStr = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

  const blocks = [];

  // Cover / Header block on Page 1
  blocks.push({
    kind: 'header',
    html: `
      <div class="pn-pdf-header">
        <div class="pn-pdf-title">${escapeHtml(title || `《${courseName}》个人专属笔记`)}</div>
        <div class="pn-pdf-meta">
          <span>课程：${escapeHtml(courseName)}</span>
          <span>·</span>
          <span>排版：${escapeHtml(modeLabel)}</span>
          <span>·</span>
          <span>共 ${entries.length} 题</span>
          <span>·</span>
          <span>导出日期：${escapeHtml(dateStr)}</span>
        </div>
      </div>
    `
  });

  entries.forEach((entry, idx) => {
    const q = entry.question;
    const noteText = entry.note;
    const num = idx + 1;
    const kpLine = (q.knowledge_points || []).slice(0, 3).join(' / ');
    const srcText = `${entry.sourceLabel}${kpLine ? ` · ${kpLine}` : ''}`;

    // Entry header (kept together with the first body block below it)
    blocks.push({
      kind: 'entry-head',
      keepWithNext: true,
      html: `
        <div class="pn-pdf-entry-head">
          <span class="pn-pdf-num">第 ${num} 题</span>
          <span class="pn-pdf-src">${escapeHtml(srcText)}</span>
        </div>
      `
    });

    if (!isNotesOnly) {
      const stemParas = splitParagraphBlocks(q.stem || '');
      stemParas.forEach((para, pIdx) => {
        blocks.push({
          kind: 'stem',
          keepWithNext: pIdx === stemParas.length - 1,
          html: `
            <div class="pn-pdf-stem ${pIdx > 0 ? 'is-cont' : ''}">
              ${pIdx === 0 ? '<div class="pn-pdf-stem-label">题目</div>' : ''}
              <div class="pn-pdf-rich">${renderMathHTML(para)}</div>
            </div>
          `
        });
      });

      const stemFigs = (q.figures || []).filter(f => f.role === 'stem' && f.data_url);
      stemFigs.forEach(fig => {
        blocks.push({
          kind: 'figure',
          html: `<div class="exam-fig-box"><img class="exam-fig-img" src="${fig.data_url}" alt=""></div>`
        });
      });
    }

    // Personal Note body (one block per paragraph so even long notes paginate gracefully!)
    const noteParas = splitParagraphBlocks(noteText);
    noteParas.forEach((para, pIdx) => {
      blocks.push({
        kind: 'note',
        html: `
          <div class="pn-pdf-note ${pIdx === 0 ? 'is-first' : 'is-cont'} ${pIdx === noteParas.length - 1 ? 'is-last' : ''}">
            ${pIdx === 0 ? '<div class="pn-pdf-note-label">我的笔记</div>' : ''}
            <div class="pn-pdf-rich">${renderMathHTML(para)}</div>
          </div>
        `
      });
    });

    // Optional blue reference answer (only when user checks it in question_then_note mode)
    if (!isNotesOnly && includeAnswer && q.answer) {
      const ansParas = splitParagraphBlocks(q.answer);
      ansParas.forEach((para, pIdx) => {
        blocks.push({
          kind: 'answer',
          html: `
            <div class="exam-ans-block pn-pdf-ans ${pIdx > 0 ? 'exam-ans-cont' : ''}">
              <div class="exam-ans-content">
                ${pIdx === 0 ? '<strong class="exam-ans-prefix">【参考答案】</strong> ' : ''}${renderMathHTML(para)}
              </div>
            </div>
          `
        });
      });
    }

    blocks.push({
      kind: 'spacer',
      html: `<div class="pn-pdf-divider"></div>`
    });
  });

  // Measure live cumulative height inside real A4 notebook content area
  const measureStage = document.createElement('div');
  measureStage.className = 'a4-measure-stage';
  measureStage.innerHTML = `<div class="a4-sheet pn-pdf-sheet"><div class="pn-pdf-content-area"></div></div>`;
  document.body.appendChild(measureStage);

  const measureArea = measureStage.querySelector('.pn-pdf-content-area');
  const usableHeightPx = measureArea.clientHeight || 960;
  const maxPageH = usableHeightPx - 14;

  const makeEl = blk => {
    const d = document.createElement('div');
    d.className = 'exam-block-flow';
    d.style.display = 'flow-root';
    d.innerHTML = blk.html;
    if (blk.kind === 'figure') d.style.minHeight = '190px';
    return d;
  };

  const getUsedHeight = () => {
    const last = measureArea.lastElementChild;
    if (!last) return 0;
    return Math.max(0, last.getBoundingClientRect().bottom - measureArea.getBoundingClientRect().top);
  };

  const pages = [];
  let currentPage = [];

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    const nextBlk = blocks[i + 1];

    // Skip divider if it would land at the top of a new page
    if (blk.kind === 'spacer' && currentPage.length === 0) continue;

    const el = makeEl(blk);
    measureArea.appendChild(el);

    let probeNextEl = null;
    if (blk.keepWithNext && nextBlk && currentPage.length > 0) {
      probeNextEl = makeEl(nextBlk);
      measureArea.appendChild(probeNextEl);
    }

    const overflows = getUsedHeight() > maxPageH || measureArea.scrollHeight > usableHeightPx;

    if (probeNextEl) probeNextEl.remove();

    if (overflows && currentPage.length > 0) {
      el.remove();
      pages.push(currentPage);
      currentPage = [];
      measureArea.innerHTML = '';
      if (blk.kind !== 'spacer') {
        currentPage.push(blk);
        measureArea.appendChild(makeEl(blk));
      }
    } else {
      currentPage.push(blk);
    }
  }
  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  document.body.removeChild(measureStage);

  const totalPages = pages.length;
  pages.forEach((pageBlocks, idx) => {
    const pageNum = idx + 1;
    const sheet = document.createElement('div');
    sheet.className = 'a4-sheet pn-pdf-sheet';
    const contentHTML = pageBlocks
      .map(b => `<div class="exam-block-flow" style="display:flow-root;">${b.html}</div>`)
      .join('');
    sheet.innerHTML = `
      <div class="pn-pdf-content-area">${contentHTML}</div>
      <div class="pn-pdf-footer">
        <span>${escapeHtml(title || `《${courseName}》个人专属笔记`)}</span>
        <span>第 ${pageNum} 页 / 共 ${totalPages} 页</span>
      </div>
    `;
    container.appendChild(sheet);
  });

  return totalPages;
}

/**
 * Render the student's Personal Notes into a multi-page A4 PDF Blob completely client-side.
 *
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.courseName
 * @param {'question_then_note'|'notes_only'} opts.layout
 * @param {boolean} [opts.includeAnswer]
 * @param {Array<{ question: object, note: string, sourceLabel: string }>} opts.entries
 * @param {(current: number, total: number) => void} [opts.onProgress]
 */
export async function generatePersonalNotesPdfBlob(opts) {
  const { title, courseName, layout = 'question_then_note', includeAnswer = false, entries = [], onProgress } = opts;
  if (!entries.length) {
    throw new Error('请至少勾选一条个人笔记后再导出 PDF');
  }

  const [{ jsPDF, domToJpeg }, katexFontCss] = await Promise.all([
    ensurePdfLibraries(),
    getEmbeddedKatexFontCss()
  ]);

  const stage = document.createElement('div');
  stage.className = 'pdf-export-stage';
  document.body.appendChild(stage);

  try {
    renderPaginatedPersonalNotes(stage, { title, courseName, layout, includeAnswer, entries });
    await waitForImagesAndFonts(stage);

    const sheets = Array.from(stage.querySelectorAll('.a4-sheet'));
    if (!sheets.length) {
      throw new Error('个人笔记页面为空，无法生成 PDF');
    }

    return await captureSheetsToPdfBlob(
      sheets,
      {
        title: title || `《${courseName}》个人专属笔记`,
        subject: `${courseName} 个人笔记`
      },
      { jsPDF, domToJpeg, katexFontCss, onProgress }
    );
  } finally {
    stage.remove();
  }
}
