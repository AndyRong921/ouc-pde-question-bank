/**
 * Direct Client-Side A4 Exam PDF Exporter (No window.print() dialog!)
 *
 * Uses the exact paginated `.a4-sheet` DOM rendered by `examPreview.js`
 * (matching 2023秋季学期数学物理方程期末考试A + KaTeX math + blue answers),
 * pre-embeds all KaTeX `.woff2` @font-face declarations cleanly (zero 404s,
 * exact regular/italic/bold weights on every page), captures each A4 sheet at
 * crisp print resolution via `modern-screenshot`, and bundles every page into
 * a true multi-page A4 PDF via `jsPDF` that downloads directly in the browser.
 */

import { renderPaginatedExam } from './examPreview.js?v=20261229g';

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

/**
 * Fetch and base64-inline all 20 vendored KaTeX .woff2 fonts ONCE per browser session.
 * Passing this exact cssText to modern-screenshot guarantees crisp regular/italic/bold
 * KaTeX rendering on every single page (zero 404s, zero font-weight fallback bugs).
 */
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

/**
 * Render an exam paper into a multi-page A4 PDF Blob completely client-side.
 *
 * @param {object} config - Effective exam header config
 * @param {Array} sections - Grouped exam sections
 * @param {boolean} showAnswers - Whether to include blue reference answers
 * @param {object} [options]
 * @param {(current: number, total: number) => void} [options.onProgress]
 * @returns {Promise<{ blob: Blob, pageCount: number }>}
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

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    pdf.setProperties({
      title: `${config.title || '模拟试卷'}${showAnswers ? '（参考答案与解析）' : ''}`,
      subject: config.subject || '海德学院数学专业课程',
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

    const blob = pdf.output('blob');
    return { blob, pageCount: total };
  } finally {
    stage.remove();
  }
}
