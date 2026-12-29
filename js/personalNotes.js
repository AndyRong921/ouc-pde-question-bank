/**
 * Personal Notes Aggregator View (「笔记与总结」->「个人笔记」子栏目)
 *
 * - Aggregates every question in the active course where the student has written text notes
 * - Supports chapter / keyword filtering, inline editing (with instant cloud sync & KaTeX preview),
 *   batch selection, and direct A4 PDF export in two layouts:
 *     1. `question_then_note`: 题目在上，笔记在下（一道题一道题输出，可选附带蓝字参考答案）
 *     2. `notes_only`: 仅导出笔记（省略题干，仅保留紧凑题号与出处索引，一道题一道题输出）
 */

import { escapeHtml, renderMathHTML } from './mathRenderer.js?v=20261229o';

export function getCourseNotedQuestions(allQuestions, store) {
  return allQuestions.filter(q => Boolean(store.getNote(q.id).trim()));
}

function formatQuestionSource(q, course) {
  if (course?.course_id === 'pde') {
    return `${q.year} 秋季 ${q.variant}卷 · ${q.question_type} 第${q.question_number}题`;
  }
  const title = q.paper_title ? q.paper_title.split('·')[0].trim() : `${q.year || ''} ${q.variant || ''}`.trim();
  return `${title} · ${q.question_type || '题'} 第${q.question_number}题`;
}

/**
 * Render the Personal Notes aggregator & export workspace inside `#summary-personal-pane`.
 */
export function renderPersonalNotesView(containerEl, opts) {
  if (!containerEl) return;
  const {
    course,
    chapterTree,
    allQuestions,
    store,
    state,
    isExporting
  } = opts;

  const notedAll = getCourseNotedQuestions(allQuestions, store);

  // Sync badge count on the subtab button
  const badgeEl = document.getElementById('badge-personal-notes');
  if (badgeEl) badgeEl.textContent = String(notedAll.length);

  // Clean up any stale deselected IDs & default new notes to selected
  const validIdSet = new Set(notedAll.map(q => q.id));
  for (const id of Array.from(state.deselectedIds)) {
    if (!validIdSet.has(id)) state.deselectedIds.delete(id);
  }

  // Update default notebook title when switching course unless user customized it
  const defaultTitle = `《${course?.name || '数学专业课程'}》个人专属笔记`;
  if (!state.customTitleByCourse[course?.course_id || 'pde']) {
    state.customTitleByCourse[course?.course_id || 'pde'] = defaultTitle;
  }
  const activeTitle = state.customTitleByCourse[course?.course_id || 'pde'];

  const kw = (state.search || '').trim().toLowerCase();
  const filtered = notedAll.filter(q => {
    if (state.chapter !== 'ALL' && (q.chapter || '其他专题') !== state.chapter) return false;
    if (!kw) return true;
    const noteText = store.getNote(q.id);
    const blob = [
      noteText,
      q.stem,
      q.stem_zh,
      q.paper_id,
      q.chapter,
      q.question_type,
      ...(q.knowledge_points || [])
    ]
      .join(' ')
      .toLowerCase();
    return blob.includes(kw);
  });

  const selectedList = filtered.filter(q => !state.deselectedIds.has(q.id));
  const chapterOptions = chapterTree
    .map(c => `<option value="${escapeHtml(c.chapter)}" ${state.chapter === c.chapter ? 'selected' : ''}>${escapeHtml(c.chapter)}</option>`)
    .join('');

  if (!notedAll.length) {
    containerEl.innerHTML = `
      <div class="pn-empty-card">
        <h3>当前课程「${escapeHtml(course?.name || '')}」暂无个人笔记</h3>
        <p>在「真题练习」或「错题库」的任意题目下方点击「个人笔记」即可记录文字笔记与公式要点（支持 <code>$...$</code> 数学公式，自动云端多设备同步）。</p>
        <p>所有题目下记录的笔记将自动汇总到这里，支持按「题目在上、笔记在下」或「仅导出笔记」两种排版一键直接下载专属 A4 PDF。</p>
        <div class="pn-empty-actions">
          <button type="button" class="btn btn-primary" data-pn-goto-practice>前往真题练习开始记笔记 →</button>
        </div>
      </div>
    `;
    return;
  }

  const cardsHtml = filtered.length
    ? filtered
        .map((q, idx) => {
          const noteText = store.getNote(q.id);
          const isChecked = !state.deselectedIds.has(q.id);
          const hasMath = /\$[^$\n]+\$/.test(noteText);
          const kpTags = (q.knowledge_points || [])
            .map(kp => `<span class="badge badge-kp">${escapeHtml(kp)}</span>`)
            .join('');

          return `
            <article class="pn-card ${isChecked ? '' : 'is-excluded'}" data-pn-qid="${escapeHtml(q.id)}">
              <div class="pn-card-head">
                <label class="pn-check-wrap" title="勾选以包含在导出 PDF 中">
                  <input type="checkbox" data-pn-select="${escapeHtml(q.id)}" ${isChecked ? 'checked' : ''}>
                  <span class="pn-card-index">#${idx + 1}</span>
                </label>
                <div class="pn-card-meta">
                  <span class="badge badge-paper">${escapeHtml(formatQuestionSource(q, course))}</span>
                  ${q.chapter ? `<span class="badge badge-type">${escapeHtml(q.chapter)}</span>` : ''}
                  ${kpTags}
                </div>
                <div class="pn-card-head-actions">
                  <button type="button" class="btn btn-sm" data-pn-locate="${escapeHtml(q.id)}">定位原题 →</button>
                  <button type="button" class="btn btn-sm btn-danger-ghost" data-pn-clear="${escapeHtml(q.id)}">清空笔记</button>
                </div>
              </div>

              <div class="pn-stem-box">
                <div class="pn-box-label">题目</div>
                <div class="pn-stem-body">${renderMathHTML(q.stem || '')}</div>
              </div>

              <div class="pn-note-edit-box">
                <div class="pn-box-label">我的笔记（自动保存 · 支持 $...$ 公式）</div>
                <textarea
                  class="pn-textarea"
                  data-pn-edit-id="${escapeHtml(q.id)}"
                  rows="3"
                  placeholder="在此补充解题思路、易错点或公式口诀..."
                >${escapeHtml(noteText)}</textarea>
                ${
                  hasMath
                    ? `<div class="pn-math-preview"><span class="pn-preview-tag">公式预览</span><div class="pn-preview-content">${renderMathHTML(noteText)}</div></div>`
                    : ''
                }
              </div>
            </article>
          `;
        })
        .join('')
    : `
      <div class="empty-state">
        <h3>当前筛选条件下没有匹配的笔记</h3>
        <p>请清空搜索关键词或切换为「全部章节」查看全部 ${notedAll.length} 条个人笔记。</p>
      </div>
    `;

  containerEl.innerHTML = `
    <div class="pn-workspace">
      <!-- Top Export & Layout Configuration Card -->
      <section class="pn-export-card">
        <div class="pn-export-top">
          <div>
            <span class="summary-sec-badge">个人专属笔记汇总</span>
            <h3 class="pn-export-heading">${escapeHtml(course?.name || '')} · 已汇总 ${notedAll.length} 道题的个人笔记</h3>
            <p class="pn-export-sub">支持直接编辑同步、勾选筛选章节，并按所选排版一键直接下载高清 A4 PDF（无需跳转打印窗口）。</p>
          </div>
          <div class="pn-export-cta">
            <button
              type="button"
              class="btn btn-primary"
              id="btn-export-personal-pdf"
              ${isExporting || !selectedList.length ? 'disabled' : ''}
            >
              ${isExporting ? '正在生成专属笔记 PDF...' : `导出专属笔记 PDF（已选 ${selectedList.length} 题）`}
            </button>
          </div>
        </div>

        <div class="pn-export-controls">
          <div class="pn-control-group pn-title-group">
            <label for="pn-title-input">专属笔记标题</label>
            <input
              type="text"
              id="pn-title-input"
              class="search-input"
              value="${escapeHtml(activeTitle)}"
              placeholder="输入导出 PDF 的封面标题"
            >
          </div>

          <div class="pn-control-group">
            <label>PDF 排版方式</label>
            <div class="segmented" id="pn-layout-switch">
              <button type="button" class="${state.layout === 'question_then_note' ? 'active' : ''}" data-pn-layout="question_then_note">题目在上，笔记在下</button>
              <button type="button" class="${state.layout === 'notes_only' ? 'active' : ''}" data-pn-layout="notes_only">仅导出笔记</button>
            </div>
          </div>

          <div class="pn-control-group ${state.layout === 'notes_only' ? 'hidden' : ''}" id="pn-include-answer-wrap">
            <label>附加选项</label>
            <label class="pn-inline-check">
              <input type="checkbox" id="pn-include-answer" ${state.includeAnswer ? 'checked' : ''}>
              <span>同时附带官方蓝字参考答案</span>
            </label>
          </div>
        </div>
      </section>

      <!-- Filter & Batch Select Bar -->
      <div class="practice-toolbar pn-filter-bar">
        <div class="toolbar-left">
          <input
            type="text"
            id="pn-search-input"
            class="search-input pn-search-input"
            value="${escapeHtml(state.search || '')}"
            placeholder="搜索笔记内容、题干或知识点..."
          >
          <select id="pn-chapter-filter" class="filter-select" style="width:auto;min-width:170px;">
            <option value="ALL">全部章节（${notedAll.length} 题）</option>
            ${chapterOptions}
          </select>
        </div>
        <div class="toolbar-right">
          <span class="result-count">已勾选 <strong>${selectedList.length}</strong> / ${filtered.length} 题</span>
          <button type="button" class="btn btn-sm" data-pn-select-all="1">全选当前</button>
          <button type="button" class="btn btn-sm" data-pn-select-all="0">取消全选</button>
        </div>
      </div>

      <!-- Aggregated Notes Feed -->
      <div class="pn-list" id="pn-list">
        ${cardsHtml}
      </div>
    </div>
  `;
}
