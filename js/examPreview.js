/**
 * Pixel-accurate A4 Paginated Exam Paper Renderer matching:
 * "2023秋季学期数学物理方程期末考试A.pdf"
 *
 * Features:
 * - Exact A4 portrait pages (210mm x 297mm) with real measured pagination
 * - Left vertical rotated student info strip + dashed "装—订—线" ONLY on Page 1
 * - Exact header with 2026年秋季学期, editable title ("……模拟试卷（一）"), scoring table
 * - Auto-filled total page count ("共 X 页") in Page 1 notice AND every page footer
 * - Exact footer: "+-----------数学物理方程------- 第 X 页 共 Y 页 +"
 * - Supports blank exam mode AND blue-text reference answer mode (#0047AB)
 * - Clean vector browser print-to-PDF via dedicated @media print container
 */

import { formatSectionHeading } from './latexGenerator.js';
import { escapeHtml, renderMathHTML } from './mathRenderer.js';

export const TYPE_ORDER = ['简答题', '填空题', '选择题', '解答题', '计算题', '证明题', '综合题'];

/**
 * Group basket items into ordered sections matching standard exam order.
 */
export function groupPaperSections(paperItems, questionById) {
  const buckets = new Map();
  paperItems.forEach(item => {
    const q = questionById.get(item.id);
    if (!q) return;
    const t = item.typeName || q.question_type || '解答题';
    if (!buckets.has(t)) buckets.set(t, []);
    buckets.get(t).push({ question: q, score: Number(item.score) || 10 });
  });

  const sortedTypes = Array.from(buckets.keys()).sort((a, b) => {
    const ia = TYPE_ORDER.indexOf(a);
    const ib = TYPE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return sortedTypes.map(typeName => ({
    typeName,
    items: buckets.get(typeName)
  }));
}

function buildHeaderBlockHTML(config, showAnswers) {
  const title = escapeHtml(config.title || '中国海洋大学全日制本科课程期末考试模拟试卷（一）');
  const subtitleHtml = showAnswers && config.answerBadge !== false
    ? `<div class="exam-answer-subtitle">参考答案与解析</div>`
    : '';
  const year = escapeHtml(config.year || '2026');
  const semester = escapeHtml(config.semester || '秋');
  const subject = escapeHtml(config.subject || '数学物理方程');
  const college = escapeHtml(config.college || '海德学院');
  const paperType = escapeHtml(config.paperType || '模拟（一）');
  const author = escapeHtml(config.author || '方钟波');
  const reviewer = escapeHtml(config.reviewer || '');
  const stationery = escapeHtml(config.stationery || '无');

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
 * Split a long answer string into paragraph-level chunks without breaking $$...$$ blocks.
 */
function splitAnswerChunks(text) {
  if (!text) return [''];
  // Protect $$...$$ blocks from being split internally
  const displayBlocks = [];
  const masked = text.replace(/\$\$[\s\S]*?\$\$/g, m => {
    const idx = displayBlocks.length;
    displayBlocks.push(m);
    return `\n@@DISP_${idx}@@\n`;
  });

  const rawParts = masked
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean);

  // Merge small standalone display equations with their preceding introductory sentence when short
  const merged = [];
  for (const part of rawParts) {
    const restored = part.replace(/@@DISP_(\d+)@@/g, (_, idx) => displayBlocks[Number(idx)]);
    if (
      merged.length > 0 &&
      /^@@DISP_\d+@@$/.test(part) &&
      merged[merged.length - 1].length < 220
    ) {
      merged[merged.length - 1] += '\n' + restored;
    } else {
      merged.push(restored);
    }
  }
  return merged.length ? merged : [text];
}

/**
 * Create flat list of measurable layout blocks (header, section titles, question stems, blue answers).
 * Splitting long answers by paragraph/display-math if needed prevents giant white gaps at page bottoms!
 */
function buildLayoutBlocks(config, sections, showAnswers) {
  const blocks = [];
  blocks.push({
    kind: 'header',
    html: buildHeaderBlockHTML(config, showAnswers)
  });

  sections.forEach((sec, sIdx) => {
    const headingText = formatSectionHeading(sIdx, sec.typeName, sec.items);
    blocks.push({
      kind: 'section',
      keepWithNext: true,
      html: `<div class="exam-sec-heading">${escapeHtml(headingText)}</div>`
    });

    sec.items.forEach((item, qIdx) => {
      const stemHtml = renderMathHTML(item.question.stem);
      const blankSpacing = !showAnswers
        ? (sec.typeName === '简答题' ? 'exam-q-compact' : 'exam-q-spacious')
        : 'exam-q-with-answer';

      blocks.push({
        kind: 'question',
        html: `
          <div class="exam-q-item ${blankSpacing}">
            <span class="exam-q-num">${qIdx + 1}.</span>
            <div class="exam-q-body">${stemHtml}</div>
          </div>
        `
      });

      if (showAnswers) {
        // Split long multi-paragraph answers into clean chunks so huge proofs paginate smoothly
        const rawAns = String(item.question.answer || '').trim();
        const chunks = splitAnswerChunks(rawAns);
        chunks.forEach((chunk, cIdx) => {
          const chunkHtml = renderMathHTML(chunk);
          const isFirst = cIdx === 0;
          const isLast = cIdx === chunks.length - 1;
          const noteHtml = isLast && item.question.answer_note
            ? `<div class="exam-ans-note">${renderMathHTML(item.question.answer_note)}</div>`
            : '';
          blocks.push({
            kind: 'answer',
            html: `
              <div class="exam-ans-block ${isFirst ? '' : 'exam-ans-cont'}">
                <div class="exam-ans-content">
                  ${isFirst ? '<strong class="exam-ans-prefix">【参考答案】</strong>' : ''}${chunkHtml}
                </div>
                ${noteHtml}
              </div>
            `
          });
        });
      }
    });
  });

  return blocks;
}

/**
 * Measure rendered blocks accurately inside an offscreen A4 container and pack into A4 sheets.
 * @param {HTMLElement} container - Target DOM element to receive `.a4-sheet` pages
 * @param {object} config - Paper header config
 * @param {Array} sections - Grouped sections
 * @param {boolean} showAnswers - Whether to render blue answers
 * @returns {number} Total page count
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

  // Measure each block's height + vertical margins
  const measured = blocks.map(blk => {
    const wrap = document.createElement('div');
    wrap.className = 'exam-block-wrap';
    wrap.innerHTML = blk.html;
    measureArea.appendChild(wrap);
    const rect = wrap.getBoundingClientRect();
    return { ...blk, height: rect.height };
  });

  document.body.removeChild(stage);

  // Pack blocks into pages respecting keepWithNext for section headings
  const pages = [];
  let currentPage = [];
  let currentHeight = 0;
  const maxPageH = usableHeightPx - 6; // small safety buffer

  for (let i = 0; i < measured.length; i++) {
    const blk = measured[i];
    const nextBlk = measured[i + 1];
    const needed = blk.keepWithNext && nextBlk
      ? blk.height + Math.min(nextBlk.height, 140)
      : blk.height;

    if (currentPage.length > 0 && currentHeight + needed > maxPageH) {
      pages.push(currentPage);
      currentPage = [];
      currentHeight = 0;
    }

    currentPage.push(blk);
    currentHeight += blk.height;
  }
  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  const totalPages = pages.length;

  // Render final exact A4 pages
  pages.forEach((pageBlocks, idx) => {
    const pageNum = idx + 1;
    const sheet = document.createElement('div');
    sheet.className = `a4-sheet ${pageNum === 1 ? 'a4-page-first' : 'a4-page-next'}`;

    const contentHTML = pageBlocks.map(b => b.html).join('');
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
