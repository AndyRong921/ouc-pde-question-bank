/**
 * Pixel-accurate A4 Paginated Exam Paper Renderer matching:
 * "2023秋季学期数学物理方程期末考试A.pdf" & OUC Haide College English Exam Layout
 *
 * Features:
 * - Exact A4 portrait pages (210mm x 297mm) with real measured pagination
 * - Left vertical rotated student info strip + dashed "装—订—线" ONLY on Page 1
 * - Exact header, editable title, scoring table, auto-filled total page count ("共 X 页")
 * - Supports Chinese exams (PDE) AND English exams (Bayesian / Haide foreign-partner courses)
 * - Supports embedded stem/answer figures cleanly on A4 preview & print PDF
 * - Automatically strips question appendices out of the exam body and collects them cleanly
 *   as Appendix A, B, C... at the VERY END of the generated exam paper!
 */

import { collectExamAppendices, formatSectionHeading } from './latexGenerator.js?v=20261229h';
import { escapeHtml, renderMathHTML } from './mathRenderer.js?v=20261229h';

export const TYPE_ORDER = ['简答题', '填空题', '选择题', '解答题', '计算题', '证明题', '综合题'];

/**
 * Group basket items into ordered sections matching the active course's question type order.
 */
export function groupPaperSections(paperItems, questionById, customTypeOrder = null) {
  const order = Array.isArray(customTypeOrder) && customTypeOrder.length ? customTypeOrder : TYPE_ORDER;
  const buckets = new Map();
  paperItems.forEach(item => {
    const q = questionById.get(item.id);
    if (!q) return;
    const t = item.typeName || q.question_type || '解答题';
    if (!buckets.has(t)) buckets.set(t, []);
    buckets.get(t).push({ question: q, score: Number(item.score) || 10 });
  });

  const sortedTypes = Array.from(buckets.keys()).sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return sortedTypes.map(typeName => ({
    typeName,
    items: buckets.get(typeName)
  }));
}

function buildHeaderBlockHTML(config, showAnswers, sections = []) {
  const isEn = config.examLanguage === 'en';
  const title = escapeHtml(config.title || '中国海洋大学全日制本科课程期末考试模拟试卷（一）');
  const subtitleText = isEn ? 'Reference Solutions' : '参考答案与解析';
  const subtitleHtml = showAnswers && config.answerBadge !== false
    ? `<div class="exam-answer-subtitle">${subtitleText}</div>`
    : '';
  const year = escapeHtml(config.year || '2026');
  const semester = escapeHtml(config.semester || (isEn ? '春' : '秋'));
  const subject = escapeHtml(config.subject || '数学物理方程');
  const college = escapeHtml(config.college || '海德学院');
  const paperType = escapeHtml(config.paperType || '模拟（一）');
  const author = escapeHtml(config.author || '方钟波');
  const reviewer = escapeHtml(config.reviewer || '');
  const stationery = escapeHtml(config.stationery || '无');

  const totalQ = sections.reduce((sum, s) => sum + (s.items?.length || 0), 0);
  const enColCount = Math.max(4, Math.min(8, totalQ || 4));
  const scoreTableHTML = isEn
    ? `
      <table class="exam-score-table">
        <tr>
          <th class="col-label">Question</th>
          ${Array.from({ length: enColCount }, (_, i) => `<th>${i + 1}</th>`).join('')}
          <th class="col-total">Total</th>
        </tr>
        <tr>
          <td class="col-label">Score</td>
          ${Array.from({ length: enColCount }, () => '<td></td>').join('')}
          <td class="col-total"></td>
        </tr>
      </table>
    `
    : `
      <table class="exam-score-table">
        <tr>
          <th class="col-label">题号</th>
          <th>一</th><th>二</th><th>三</th><th>四</th><th>五</th><th>六</th><th>七</th><th>八</th>
          <th class="col-total">总分</th>
        </tr>
        <tr>
          <td class="col-label">得分</td>
          <td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
          <td class="col-total"></td>
        </tr>
      </table>
    `;

  return `
    <div class="exam-header-block">
      <div class="exam-main-title">${title}</div>
      ${subtitleHtml}
      <div class="exam-meta-row">
        <span class="exam-u exam-u-year">${year}</span>年<span class="exam-u exam-u-sem">${semester}</span>季学期
        <span class="exam-meta-gap"></span>
        考试科目：<span class="exam-u exam-u-subj">${subject}</span>
        <span class="exam-meta-gap"></span>
        学院：<span class="exam-u exam-u-col">${college}</span>
      </div>
      <div class="exam-meta-row">
        试卷类型：<span class="exam-u exam-u-type">${paperType}</span>卷
        <span class="exam-meta-gap"></span>
        命题人：<span class="exam-u exam-u-auth">${author}</span>
        <span class="exam-meta-gap"></span>
        审核人：<span class="exam-u exam-u-rev">${reviewer || '&nbsp;'}</span>
      </div>
      <div class="exam-notice-row">
        <strong class="exam-notice-label">考试说明：</strong>本课程为闭卷考试，共<span class="exam-u exam-u-pg" data-total-pages>1</span>页，除考场规定的必需用品外还可携带的文具有<span class="exam-u exam-u-st">${stationery}</span>。
      </div>
      ${scoreTableHTML}
    </div>
  `;
}

function buildBindingStripHTML() {
  return `
    <div class="exam-binding-area" aria-hidden="true">
      <div class="exam-student-strip">
        <span>学号：<i class="strip-line w-md"></i></span>
        <span>姓名：<i class="strip-line w-md"></i></span>
        <span>专业年级：<i class="strip-line w-lg"></i></span>
        <span>授课教师：<i class="strip-line w-md"></i></span>
        <span>考场教室号：<i class="strip-line w-sm"></i></span>
        <span>座号：<i class="strip-line w-xs"></i></span>
      </div>
      <div class="exam-binding-line">
        <span class="bind-dash"></span>
        <span class="bind-char">线</span>
        <span class="bind-dash"></span>
        <span class="bind-char">订</span>
        <span class="bind-dash"></span>
        <span class="bind-char">装</span>
        <span class="bind-dash"></span>
      </div>
    </div>
  `;
}

function buildFooterHTML(subject, pageNum, totalPages) {
  return `
    <div class="exam-page-footer">
      <span class="footer-plus">+</span>
      <span class="footer-dashes-long"></span>
      <span class="footer-subject">${escapeHtml(subject || '数学物理方程')}</span>
      <span class="footer-dashes-short"></span>
      <span class="footer-pages">第 ${pageNum} 页 共 ${totalPages} 页</span>
      <span class="footer-plus footer-plus-right">+</span>
    </div>
  `;
}

/**
 * Split a long text string (answer or appendix) into paragraph-level chunks without
 * breaking $$...$$ math blocks or fenced ```code``` blocks!
 */
function splitRichChunks(text) {
  if (!text) return [''];
  const protectedBlocks = [];
  let masked = String(text).replace(/```[\s\S]*?```/g, m => {
    const idx = protectedBlocks.length;
    protectedBlocks.push(m);
    return `\n@@PROT_${idx}@@\n`;
  });
  masked = masked.replace(/\$\$[\s\S]*?\$\$/g, m => {
    const idx = protectedBlocks.length;
    protectedBlocks.push(m);
    return `\n@@PROT_${idx}@@\n`;
  });

  const rawParts = masked
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean);

  const merged = [];
  for (const part of rawParts) {
    const restored = part.replace(/@@PROT_(\d+)@@/g, (_, idx) => protectedBlocks[Number(idx)]);
    if (
      merged.length > 0 &&
      /^@@PROT_\d+@@$/.test(part) &&
      restored.startsWith('$$') &&
      merged[merged.length - 1].length < 220
    ) {
      merged[merged.length - 1] += '\n' + restored;
    } else {
      merged.push(restored);
    }
  }
  return merged.length ? merged : [text];
}

function renderExamFigureHTML(fig, isAnswer = false) {
  if (!fig || !fig.data_url) return '';
  const cap = fig.caption_en || fig.caption_zh || '';
  return `
    <div class="exam-fig-box ${isAnswer ? 'exam-fig-answer' : ''}">
      <img src="${fig.data_url}" alt="${escapeHtml(cap)}" class="exam-fig-img">
      ${cap ? `<div class="exam-fig-cap">${escapeHtml(cap)}</div>` : ''}
    </div>
  `;
}

/**
 * Create flat list of measurable layout blocks (header, sections, stems, figures, blue answers,
 * AND collected end-of-paper Appendices!).
 */
function buildLayoutBlocks(config, sections, showAnswers) {
  const isEn = config.examLanguage === 'en';
  const blocks = [];

  blocks.push({
    kind: 'header',
    html: buildHeaderBlockHTML(config, showAnswers, sections)
  });

  const { list: appendices, byKey: appendixByKey } = collectExamAppendices(sections, {
    includeBayesDistTable: config.courseId === 'bayes_test'
  });

  sections.forEach((sec, sIdx) => {
    const headingText = formatSectionHeading(sIdx, sec.typeName, sec.items, config.examLanguage || 'zh');
    blocks.push({
      kind: 'section',
      keepWithNext: true,
      html: `<div class="exam-sec-heading">${escapeHtml(headingText)}</div>`
    });

    sec.items.forEach((item, qIdx) => {
      const q = item.question;
      const app = q.appendix;
      const appRefNote = app && app.key && appendixByKey.has(app.key)
        ? `<div class="exam-app-ref-note"><em>(Refer to Appendix ${appendixByKey.get(app.key).letter} at the end of this examination paper.)</em></div>`
        : '';

      const stemChunks = splitRichChunks(q.stem || '');
      const blankSpacing = !showAnswers
        ? (sec.typeName === '简答题' ? 'exam-q-compact' : 'exam-q-spacious')
        : 'exam-q-with-answer';

      stemChunks.forEach((sc, cIdx) => {
        const isFirst = cIdx === 0;
        const isLast = cIdx === stemChunks.length - 1;
        const scoreTag = isFirst && isEn ? `<span class="exam-q-marks">[${item.score} marks]</span> ` : '';
        blocks.push({
          kind: 'question',
          html: `
            <div class="exam-q-item ${isLast ? blankSpacing : 'exam-q-cont'}">
              <span class="exam-q-num">${isFirst ? `${qIdx + 1}.` : ''}</span>
              <div class="exam-q-body">${scoreTag}${renderMathHTML(sc)}${isLast ? appRefNote : ''}</div>
            </div>
          `
        });
      });

      // Stem figures (plots directly part of the question, e.g. ACF / scatter / PPC 4-panel)
      const stemFigs = (q.figures || []).filter(f => f.role === 'stem' && f.data_url);
      stemFigs.forEach(fig => {
        blocks.push({
          kind: 'figure',
          html: renderExamFigureHTML(fig, false)
        });
      });

      if (showAnswers) {
        const rawAns = String(q.answer || '').trim();
        const chunks = splitRichChunks(rawAns);
        const ansPrefix = isEn ? '[Solution]' : '【参考答案】';

        chunks.forEach((chunk, cIdx) => {
          const chunkHtml = renderMathHTML(chunk);
          const isFirst = cIdx === 0;
          const isLast = cIdx === chunks.length - 1;
          const noteHtml = isLast && q.answer_note
            ? `<div class="exam-ans-note">${renderMathHTML(q.answer_note)}</div>`
            : '';
          blocks.push({
            kind: 'answer',
            html: `
              <div class="exam-ans-block ${isFirst ? '' : 'exam-ans-cont'}">
                <div class="exam-ans-content">
                  ${isFirst ? `<strong class="exam-ans-prefix">${ansPrefix}</strong> ` : ''}${chunkHtml}
                </div>
                ${noteHtml}
              </div>
            `
          });
        });

        const ansFigs = (q.figures || []).filter(f => f.role === 'answer' && f.data_url);
        ansFigs.forEach(fig => {
          blocks.push({
            kind: 'figure',
            html: renderExamFigureHTML(fig, true)
          });
        });
      }
    });
  });

  // Collect and place all Appendices cleanly at the VERY END of the exam paper!
  if (appendices.length > 0) {
    appendices.forEach((app, aIdx) => {
      const cleanTitle = String(app.title_en || app.title_zh || '').replace(/^Appendix\s*[A-Z]?\s*[:：]\s*/i, '').trim();
      const appTitle = `Appendix ${app.letter}: ${cleanTitle}`;
      blocks.push({
        kind: 'appendix-heading',
        forcePageBreak: aIdx === 0,
        keepWithNext: true,
        html: `<div class="exam-sec-heading exam-appendix-heading">${escapeHtml(appTitle)}</div>`
      });

      const appContent = String(app.content_en || app.content_zh || '').trim();
      if (appContent) {
        const appChunks = splitRichChunks(appContent);
        appChunks.forEach(chunk => {
          blocks.push({
            kind: 'appendix-body',
            html: `<div class="exam-appendix-body">${renderMathHTML(chunk)}</div>`
          });
        });
      }

      if (Array.isArray(app.figures)) {
        app.figures.forEach(fig => {
          if (fig.data_url) {
            blocks.push({
              kind: 'appendix-fig',
              html: renderExamFigureHTML(fig, false)
            });
          }
        });
      }
    });
  }

  return blocks;
}

/**
 * Measure rendered blocks accurately inside an offscreen A4 container and pack into A4 sheets.
 * Waits synchronously for any inline base64 images (already instant in DOM) or uses safe fallback height.
 */
export function renderPaginatedExam(container, config, sections, showAnswers = false) {
  container.innerHTML = '';
  if (!sections.length) {
    container.innerHTML = `
      <div class="exam-empty-preview">
        <div class="empty-icon">📄</div>
        <h3>当前组卷篮为空</h3>
        <p>请从左侧「按知识点一键智能组卷」，或在题库中点击「+ 选入组卷」添加试题。</p>
      </div>
    `;
    return 0;
  }

  const blocks = buildLayoutBlocks(config, sections, showAnswers);

  // Create offscreen A4 measurement stage with exact print CSS dimensions
  const stage = document.createElement('div');
  stage.className = 'a4-measure-stage';
  stage.innerHTML = `<div class="a4-sheet a4-measure-sheet"><div class="exam-content-area"></div></div>`;
  document.body.appendChild(stage);

  const measureArea = stage.querySelector('.exam-content-area');
  const usableHeightPx = measureArea.clientHeight || 930;
  // Safe bottom buffer so tall equations / descenders NEVER clip at the bottom of .exam-content-area
  const maxPageH = usableHeightPx - 14;

  const makeBlockEl = blk => {
    const tmp = document.createElement('div');
    tmp.className = 'exam-block-flow';
    tmp.style.display = 'flow-root';
    tmp.innerHTML = blk.html;
    if (blk.kind === 'figure' || blk.kind === 'appendix-fig') {
      tmp.style.minHeight = '210px';
    }
    return tmp;
  };

  const getUsedHeight = () => {
    const last = measureArea.lastElementChild;
    if (!last) return 0;
    const areaTop = measureArea.getBoundingClientRect().top;
    const lastBottom = last.getBoundingClientRect().bottom;
    return Math.max(0, lastBottom - areaTop);
  };

  // Pack blocks into real pages by measuring LIVE cumulative bottom offset inside measureArea
  // (accounts accurately for margins, KaTeX display math heights, and Chinese font metrics!)
  const pages = [];
  let currentPage = [];

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    const nextBlk = blocks[i + 1];

    if (blk.forcePageBreak && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      measureArea.innerHTML = '';
    }

    const el = makeBlockEl(blk);
    measureArea.appendChild(el);

    // If this block must stay with the following block (e.g. section heading), also test next block height
    let probeNextEl = null;
    if (blk.keepWithNext && nextBlk && currentPage.length > 0) {
      probeNextEl = makeBlockEl(nextBlk);
      measureArea.appendChild(probeNextEl);
    }

    const usedH = getUsedHeight();
    const overflows = usedH > maxPageH || measureArea.scrollHeight > usableHeightPx;

    if (probeNextEl) {
      probeNextEl.remove();
    }

    if (overflows && currentPage.length > 0) {
      // Push current block to a fresh page
      el.remove();
      pages.push(currentPage);
      currentPage = [blk];
      measureArea.innerHTML = '';
      measureArea.appendChild(makeBlockEl(blk));
    } else {
      currentPage.push(blk);
    }
  }
  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  document.body.removeChild(stage);

  const totalPages = pages.length;

  pages.forEach((pageBlocks, idx) => {
    const pageNum = idx + 1;
    const sheet = document.createElement('div');
    sheet.className = `a4-sheet ${pageNum === 1 ? 'a4-page-first' : 'a4-page-next'}`;

    const contentHTML = pageBlocks
      .map(b => `<div class="exam-block-flow" style="display:flow-root;">${b.html}</div>`)
      .join('');
    sheet.innerHTML = `
      ${pageNum === 1 ? buildBindingStripHTML() : ''}
      <div class="exam-content-area">${contentHTML}</div>
      ${buildFooterHTML(config.subject, pageNum, totalPages)}
    `;

    const pgSpan = sheet.querySelector('[data-total-pages]');
    if (pgSpan) pgSpan.textContent = String(totalPages);

    container.appendChild(sheet);
  });

  return totalPages;
}
