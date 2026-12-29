/**
 * Interactive Radiating Mind-Map for Knowledge Point Frequency Atlas
 * （知识点考频图谱 · 思维导图树状发散视图）
 *
 * Interaction Hierarchy:
 * 1. Overview Mode (总览辐射图):
 *    Center Course Root radiates bilaterally (left & right) via smooth cubic Bezier SVG
 *    curves to every Chapter Branch, showing exam counts, leaf counts, and mastery ratio.
 * 2. Branch Mode (点击分支进入 -> 显示具体叶子):
 *    Focused Chapter Branch fans out via curved Bezier paths to all its Knowledge Point
 *    Leaf Nodes (with exam frequency, mastery progress, wrong count, and smart-exam pin).
 * 3. Leaf Detail Panel (点击叶子进入 -> 对应具体真题 + 知识点总结直跳):
 *    Opens interactive matching exam question cards right below the tree + 1-click jump
 *    to the exact matching section in「笔记与总结」and「真题练习」.
 * 4. Full-Tree Mode (全景展开):
 *    Displays Root -> all Chapters -> all Leaves in a 3-tier left-to-right tree.
 */

import { escapeHtml } from './mathRenderer.js?v=20261229k';

const BRANCH_PALETTES = [
  { key: 'navy', stroke: '#1d4ed8', greenStroke: '#155e42', soft: '#eff6ff', border: '#93c5fd', darkStroke: '#60a5fa', darkSoft: '#172554', darkBorder: '#1e40af' },
  { key: 'teal', stroke: '#0f766e', greenStroke: '#0f766e', soft: '#f0fdfa', border: '#99f6e4', darkStroke: '#2dd4bf', darkSoft: '#134e4a', darkBorder: '#115e59' },
  { key: 'indigo', stroke: '#4338ca', greenStroke: '#2b6cb0', soft: '#eef2ff', border: '#a5b4fc', darkStroke: '#818cf8', darkSoft: '#1e1b4b', darkBorder: '#3730a3' },
  { key: 'amber', stroke: '#b45309', greenStroke: '#9c5a0e', soft: '#fffbeb', border: '#fcd34d', darkStroke: '#fbbf24', darkSoft: '#451a03', darkBorder: '#92400e' },
  { key: 'sky', stroke: '#0369a1', greenStroke: '#0e7490', soft: '#f0f9ff', border: '#7dd3fc', darkStroke: '#38bdf8', darkSoft: '#0c4a6e', darkBorder: '#075985' },
  { key: 'slate', stroke: '#475569', greenStroke: '#3f6250', soft: '#f8fafc', border: '#cbd5e1', darkStroke: '#94a3b8', darkSoft: '#1e293b', darkBorder: '#334155' }
];

let activeResizeObserver = null;

function getPalette(index) {
  return BRANCH_PALETTES[index % BRANCH_PALETTES.length];
}

function getStrokeColor(palette) {
  const theme = document.documentElement.dataset.theme;
  if (theme === 'dark') return palette.darkStroke;
  if (theme === 'green') return palette.greenStroke || palette.stroke;
  return palette.stroke;
}

/**
 * Draw crisp cubic Bezier SVG connectors between parent and child nodes
 * based on their actual rendered DOM geometry (zero overlapping text!).
 */
export function drawMindMapConnectors(stageEl) {
  if (!stageEl) return;
  const svg = stageEl.querySelector('.mm-svg-layer');
  if (!svg) return;

  const rect = stageEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(stageEl.scrollWidth || rect.width));
  const h = Math.max(1, Math.round(stageEl.scrollHeight || rect.height));
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

  const isCompact = window.innerWidth <= 860;
  const nodesById = new Map();
  stageEl.querySelectorAll('[data-mm-node-id]').forEach(el => {
    nodesById.set(el.dataset.mmNodeId, el);
  });

  const paths = [];
  const dots = [];

  stageEl.querySelectorAll('[data-mm-parent]').forEach(childEl => {
    const parentId = childEl.dataset.mmParent;
    const parentEl = nodesById.get(parentId);
    if (!parentEl) return;

    const pRect = parentEl.getBoundingClientRect();
    const cRect = childEl.getBoundingClientRect();

    const pLeft = pRect.left - rect.left;
    const pRight = pRect.right - rect.left;
    const pMidX = (pLeft + pRight) / 2;
    const pMidY = (pRect.top + pRect.bottom) / 2 - rect.top;
    const pBottom = pRect.bottom - rect.top;

    const cLeft = cRect.left - rect.left;
    const cRight = cRect.right - rect.left;
    const cMidY = (cRect.top + cRect.bottom) / 2 - rect.top;

    const paletteIdx = Number(childEl.dataset.mmColorIdx || 0);
    const palette = getPalette(paletteIdx);
    const stroke = getStrokeColor(palette);
    const isActive = childEl.classList.contains('is-active');
    const isDimmed = childEl.classList.contains('is-dimmed');

    let x1, y1, x2, y2, d;

    if (isCompact) {
      // Clean vertical-trunk to right-child Bezier curve on narrow mobile screens
      x1 = Math.max(12, pLeft + 18);
      y1 = pBottom;
      x2 = cLeft;
      y2 = cMidY;
      const midY = y1 + (y2 - y1) * 0.65;
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x1.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    } else {
      const side = childEl.dataset.mmSide || (cLeft >= pMidX ? 'right' : 'left');
      if (side === 'left') {
        x1 = pLeft;
        y1 = pMidY;
        x2 = cRight;
        y2 = cMidY;
      } else {
        x1 = pRight;
        y1 = pMidY;
        x2 = cLeft;
        y2 = cMidY;
      }
      const dx = Math.abs(x2 - x1);
      const bend = Math.max(28, dx * 0.52);
      const cx1 = side === 'left' ? x1 - bend : x1 + bend;
      const cx2 = side === 'left' ? x2 + bend : x2 - bend;
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${y1.toFixed(1)}, ${cx2.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }

    const strokeWidth = isActive ? 3 : 2;
    const opacity = isDimmed ? 0.28 : isActive ? 0.98 : 0.72;
    paths.push(
      `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" opacity="${opacity}"/>`
    );
    dots.push(
      `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="${isActive ? 4 : 3}" fill="${stroke}" opacity="${opacity}"/>`
    );
  });

  svg.innerHTML = paths.join('') + dots.join('');
}

function attachStageObserver(stageEl) {
  if (activeResizeObserver) {
    activeResizeObserver.disconnect();
    activeResizeObserver = null;
  }
  const redraw = () => requestAnimationFrame(() => drawMindMapConnectors(stageEl));
  redraw();
  setTimeout(redraw, 90);

  if (typeof ResizeObserver !== 'undefined') {
    activeResizeObserver = new ResizeObserver(redraw);
    activeResizeObserver.observe(stageEl);
  }
}

/**
 * Compute per-chapter and per-KP stats once per render.
 */
function buildEnrichedChapters(chapterTree, allQuestions, store) {
  return chapterTree.map((ch, idx) => {
    const chQs = allQuestions.filter(q => (q.chapter || '其他专题') === ch.chapter);
    const chMastered = chQs.filter(q => store.isMastered(q.id)).length;
    const chWrong = chQs.filter(q => store.isWrong(q.id)).length;
    const enrichedKps = ch.kps.map(kp => {
      const qs = allQuestions.filter(q => (q.knowledge_points || []).includes(kp.name));
      const mastered = qs.filter(q => store.isMastered(q.id)).length;
      const wrong = qs.filter(q => store.isWrong(q.id)).length;
      return {
        name: kp.name,
        count: kp.count,
        qs,
        mastered,
        wrong,
        pct: kp.count ? Math.round((mastered / kp.count) * 100) : 0
      };
    });
    return {
      index: idx,
      palette: getPalette(idx),
      chapter: ch.chapter,
      count: ch.count,
      mastered: chMastered,
      wrong: chWrong,
      pct: ch.count ? Math.round((chMastered / ch.count) * 100) : 0,
      kps: enrichedKps
    };
  });
}

function renderBranchCardHTML(ch, { side, parentId, isActive = false }) {
  return `
    <button
      type="button"
      class="mm-node mm-branch-node mm-tone-${ch.palette.key} ${isActive ? 'is-active' : ''}"
      data-mm-node-id="ch-${ch.index}"
      data-mm-parent="${escapeHtml(parentId)}"
      data-mm-side="${side}"
      data-mm-color-idx="${ch.index}"
      data-mm-open-branch="${escapeHtml(ch.chapter)}"
    >
      <div class="mm-branch-top">
        <span class="mm-branch-title">${escapeHtml(ch.chapter)}</span>
        <span class="mm-count-pill ${ch.count >= 60 ? 'hot' : ''}">${ch.count} 题</span>
      </div>
      <div class="mm-branch-meta">
        <span>${ch.kps.length} 个知识点</span>
        <span>已掌握 ${ch.mastered}/${ch.count}</span>
        ${ch.wrong ? `<span class="mm-wrong-tag">错题 ${ch.wrong}</span>` : ''}
      </div>
      <div class="mm-progress-track">
        <div class="mm-progress-fill" style="width:${ch.pct}%"></div>
      </div>
      <div class="mm-branch-cue">点击进入展开叶子 →</div>
    </button>
  `;
}

function renderLeafCardHTML(kp, ch, { parentId, side, isSelected, isDimmed, isSmartPinned, hasSummary }) {
  return `
    <div
      class="mm-node mm-leaf-node mm-tone-${ch.palette.key} ${isSelected ? 'is-active' : ''} ${isDimmed ? 'is-dimmed' : ''}"
      data-mm-node-id="kp-${ch.index}-${encodeURIComponent(kp.name)}"
      data-mm-parent="${escapeHtml(parentId)}"
      data-mm-side="${side}"
      data-mm-color-idx="${ch.index}"
      data-mm-open-leaf="${escapeHtml(kp.name)}"
      data-mm-leaf-chapter="${escapeHtml(ch.chapter)}"
      role="button"
      tabindex="0"
    >
      <div class="mm-leaf-main">
        <div class="mm-leaf-title-row">
          <span class="mm-leaf-title">${escapeHtml(kp.name)}</span>
          <span class="mm-count-pill ${kp.count >= 15 ? 'hot' : ''}">${kp.count} 题</span>
        </div>
        <div class="mm-leaf-meta">
          <span>已掌握 ${kp.mastered}/${kp.count}</span>
          ${kp.wrong ? `<span class="mm-wrong-tag">错题 ${kp.wrong}</span>` : ''}
          ${hasSummary ? `<span class="mm-summary-chip">含知识点总结</span>` : ''}
        </div>
        <div class="mm-progress-track thin">
          <div class="mm-progress-fill" style="width:${kp.pct}%"></div>
        </div>
      </div>
      <div class="mm-leaf-side-actions">
        <button
          type="button"
          class="btn btn-sm ${isSmartPinned ? 'btn-primary' : ''}"
          data-mm-toggle-smart="${escapeHtml(kp.name)}"
          title="勾选为一键组卷的老师重点"
        >${isSmartPinned ? '✓ 重点' : '+ 重点'}</button>
      </div>
    </div>
  `;
}

/**
 * Render the complete Mind-Map workspace (controls + breadcrumb + Bezier canvas + leaf detail panel).
 */
export function renderKnowledgeMindMap(containerEl, opts) {
  if (!containerEl) return;
  const {
    course,
    chapterTree,
    allQuestions,
    store,
    smartSelectedKPs,
    summarySections,
    state,
    buildQuestionCardHTML
  } = opts;

  const chapters = buildEnrichedChapters(chapterTree, allQuestions, store);
  if (!chapters.length) {
    containerEl.innerHTML = `<div class="empty-state"><h3>暂无知识点数据</h3></div>`;
    return;
  }

  const totalQ = allQuestions.length;
  const totalMastered = allQuestions.filter(q => store.isMastered(q.id)).length;
  const totalPct = totalQ ? Math.round((totalMastered / totalQ) * 100) : 0;
  const totalKPs = chapters.reduce((s, c) => s + c.kps.length, 0);

  // Map KP name -> matching summary sections (only when viewing PDE or matching course)
  const kpToSummaryMap = new Map();
  if (course?.course_id === 'pde' && Array.isArray(summarySections)) {
    summarySections.forEach(sec => {
      (sec.relatedKPs || []).forEach(kpName => {
        if (!kpToSummaryMap.has(kpName)) kpToSummaryMap.set(kpName, []);
        kpToSummaryMap.get(kpName).push(sec);
      });
    });
  }

  // Validate active branch & leaf against current course
  let activeChapterObj = state.chapter
    ? chapters.find(c => c.chapter === state.chapter) || null
    : null;
  if (state.mode === 'branch' && !activeChapterObj) {
    state.mode = 'overview';
    state.chapter = null;
    state.kp = null;
  }

  let activeLeafObj = null;
  if (state.kp) {
    const searchPool = activeChapterObj ? [activeChapterObj] : chapters;
    for (const ch of searchPool) {
      const found = ch.kps.find(k => k.name === state.kp);
      if (found) {
        activeLeafObj = { kp: found, ch };
        if (!activeChapterObj) activeChapterObj = ch;
        break;
      }
    }
    if (!activeLeafObj) {
      state.kp = null;
    }
  }

  // ---- 1. Top Breadcrumb & Mode Controls ----
  const breadcrumbItems = [
    `<button type="button" class="mm-crumb ${state.mode === 'overview' && !activeLeafObj ? 'active' : ''}" data-mm-mode="overview">${escapeHtml(course?.name || '课程总览')}</button>`
  ];
  if (state.mode === 'branch' && activeChapterObj) {
    breadcrumbItems.push(`<span class="mm-crumb-sep">/</span>`);
    breadcrumbItems.push(
      `<button type="button" class="mm-crumb ${!activeLeafObj ? 'active' : ''}" data-mm-open-branch="${escapeHtml(activeChapterObj.chapter)}">${escapeHtml(activeChapterObj.chapter)}</button>`
    );
  } else if (state.mode === 'full') {
    breadcrumbItems.push(`<span class="mm-crumb-sep">/</span>`);
    breadcrumbItems.push(`<span class="mm-crumb active">全景展开</span>`);
  }
  if (activeLeafObj) {
    breadcrumbItems.push(`<span class="mm-crumb-sep">/</span>`);
    breadcrumbItems.push(`<span class="mm-crumb active">${escapeHtml(activeLeafObj.kp.name)}</span>`);
  }

  const topBarHtml = `
    <div class="mm-header-bar">
      <div class="mm-breadcrumb" aria-label="思维导图层级路径">
        ${breadcrumbItems.join('')}
      </div>
      <div class="mm-header-actions">
        ${
          state.mode !== 'overview'
            ? `<button type="button" class="btn btn-sm" data-mm-mode="overview">返回全部分支</button>`
            : ''
        }
        <button type="button" class="btn btn-sm ${state.mode === 'full' ? 'btn-primary' : ''}" data-mm-mode="${state.mode === 'full' ? 'overview' : 'full'}">
          ${state.mode === 'full' ? '收起为总览辐射图' : '全景展开全部叶子'}
        </button>
      </div>
    </div>
  `;

  // ---- 2. Canvas Stage HTML ----
  let stageHtml = '';

  if (state.mode === 'overview') {
    const mid = Math.ceil(chapters.length / 2);
    const leftChapters = chapters.slice(0, mid);
    const rightChapters = chapters.slice(mid);

    stageHtml = `
      <div class="mm-stage mm-stage-overview" id="mm-stage">
        <svg class="mm-svg-layer" aria-hidden="true"></svg>
        <div class="mm-col mm-col-left">
          ${leftChapters.map(ch => renderBranchCardHTML(ch, { side: 'left', parentId: 'mm-root' })).join('')}
        </div>
        <div class="mm-col mm-col-center">
          <div class="mm-node mm-root-node" data-mm-node-id="mm-root">
            <span class="mm-root-kicker">考频思维导图</span>
            <h3 class="mm-root-title">${escapeHtml(course?.name || '数学专业课程')}</h3>
            <div class="mm-root-stats">
              <span>${chapters.length} 大分支</span>
              <span>·</span>
              <span>${totalKPs} 个知识点</span>
              <span>·</span>
              <span>${totalQ} 道真题</span>
            </div>
            <div class="mm-root-progress">
              <div class="mm-root-progress-bar"><span style="width:${totalPct}%"></span></div>
              <small>总体已掌握 ${totalMastered}/${totalQ}（${totalPct}%）</small>
            </div>
            <div class="mm-root-tip">点击两侧任意分支展开具体知识点叶子</div>
          </div>
        </div>
        <div class="mm-col mm-col-right">
          ${rightChapters.map(ch => renderBranchCardHTML(ch, { side: 'right', parentId: 'mm-root' })).join('')}
        </div>
      </div>
    `;
  } else if (state.mode === 'branch' && activeChapterObj) {
    const ch = activeChapterObj;
    const siblingPillsHtml = chapters
      .map(
        sib => `
          <button
            type="button"
            class="mm-sibling-pill mm-tone-${sib.palette.key} ${sib.chapter === ch.chapter ? 'active' : ''}"
            data-mm-open-branch="${escapeHtml(sib.chapter)}"
          >${escapeHtml(sib.chapter)} <span>${sib.count}</span></button>
        `
      )
      .join('');

    stageHtml = `
      <div class="mm-sibling-strip" aria-label="快速切换其他分支">
        ${siblingPillsHtml}
      </div>
      <div class="mm-stage mm-stage-branch" id="mm-stage">
        <svg class="mm-svg-layer" aria-hidden="true"></svg>
        <div class="mm-col mm-col-trunk">
          <div
            class="mm-node mm-trunk-node mm-tone-${ch.palette.key}"
            data-mm-node-id="trunk-${ch.index}"
          >
            <span class="mm-trunk-badge">当前展开分支</span>
            <h3 class="mm-trunk-title">${escapeHtml(ch.chapter)}</h3>
            <div class="mm-trunk-stats">
              <span>${ch.kps.length} 个知识点叶子</span>
              <span>·</span>
              <span>共 ${ch.count} 道历年真题</span>
            </div>
            <div class="mm-progress-track">
              <div class="mm-progress-fill" style="width:${ch.pct}%"></div>
            </div>
            <div class="mm-trunk-sub">已掌握 ${ch.mastered}/${ch.count}${ch.wrong ? ` · 错题 ${ch.wrong} 道` : ''}</div>
            <div class="mm-trunk-actions">
              <button type="button" class="btn btn-sm btn-primary" data-mm-practice-chapter="${escapeHtml(ch.chapter)}">刷本章全部 ${ch.count} 题 →</button>
              <button type="button" class="btn btn-sm" data-mm-mode="overview">← 返回总览</button>
            </div>
          </div>
        </div>
        <div class="mm-col mm-col-leaves">
          ${ch.kps
            .map(kp =>
              renderLeafCardHTML(kp, ch, {
                parentId: `trunk-${ch.index}`,
                side: 'right',
                isSelected: activeLeafObj?.kp.name === kp.name,
                isDimmed: Boolean(activeLeafObj && activeLeafObj.kp.name !== kp.name),
                isSmartPinned: smartSelectedKPs.has(kp.name),
                hasSummary: (kpToSummaryMap.get(kp.name) || []).length > 0
              })
            )
            .join('')}
        </div>
      </div>
    `;
  } else {
    // Full 3-tier left-to-right tree: Root -> All Chapters -> All Leaves
    stageHtml = `
      <div class="mm-stage mm-stage-full" id="mm-stage">
        <svg class="mm-svg-layer" aria-hidden="true"></svg>
        <div class="mm-col mm-col-full-root">
          <button type="button" class="mm-node mm-root-node compact" data-mm-node-id="mm-root" data-mm-mode="overview">
            <span class="mm-root-kicker">全课程思维导图</span>
            <h3 class="mm-root-title">${escapeHtml(course?.name || '数学专业课程')}</h3>
            <div class="mm-root-stats">${chapters.length} 分支 · ${totalKPs} 叶子 · ${totalQ} 题</div>
          </button>
        </div>
        <div class="mm-full-branches">
          ${chapters
            .map(
              ch => `
                <div class="mm-full-row">
                  <div class="mm-full-branch-cell">
                    ${renderBranchCardHTML(ch, {
                      side: 'right',
                      parentId: 'mm-root',
                      isActive: activeLeafObj?.ch.chapter === ch.chapter
                    })}
                  </div>
                  <div class="mm-full-leaves-cell">
                    ${ch.kps
                      .map(kp =>
                        renderLeafCardHTML(kp, ch, {
                          parentId: `ch-${ch.index}`,
                          side: 'right',
                          isSelected: activeLeafObj?.kp.name === kp.name,
                          isDimmed: Boolean(activeLeafObj && activeLeafObj.kp.name !== kp.name),
                          isSmartPinned: smartSelectedKPs.has(kp.name),
                          hasSummary: (kpToSummaryMap.get(kp.name) || []).length > 0
                        })
                      )
                      .join('')}
                  </div>
                </div>
              `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  // ---- 3. Leaf Detail Panel (Corresponding Summary + Specific Questions!) ----
  let detailHtml = '';
  if (activeLeafObj) {
    const { kp, ch } = activeLeafObj;
    const summaryHits = kpToSummaryMap.get(kp.name) || [];
    const isSmartPinned = smartSelectedKPs.has(kp.name);
    const limit = state.showAllQuestions ? kp.qs.length : Math.min(6, kp.qs.length);
    const visibleQs = kp.qs.slice(0, limit);

    const summaryBtnsHtml = summaryHits
      .map(
        sec =>
          `<button type="button" class="btn btn-sm" data-mm-jump-summary="${escapeHtml(sec.id)}">查看知识点总结：${escapeHtml(sec.badge)} →</button>`
      )
      .join('');

    detailHtml = `
      <section class="mm-leaf-detail mm-tone-${ch.palette.key}" id="mm-leaf-detail">
        <div class="mm-detail-head">
          <div class="mm-detail-title-wrap">
            <span class="mm-detail-kicker">${escapeHtml(ch.chapter)} · 叶子考点详情</span>
            <h3 class="mm-detail-title">${escapeHtml(kp.name)}</h3>
            <p class="mm-detail-sub">
              收录历年真题 <strong>${kp.count}</strong> 道 · 已掌握 <strong>${kp.mastered}</strong> 道${kp.wrong ? ` · 错题库 <strong>${kp.wrong}</strong> 道` : ''}
            </p>
          </div>
          <div class="mm-detail-actions">
            <button type="button" class="btn btn-sm btn-primary" data-mm-practice-kp="${escapeHtml(kp.name)}">去题库专项刷这 ${kp.count} 题 →</button>
            ${summaryBtnsHtml}
            <button type="button" class="btn btn-sm ${isSmartPinned ? 'btn-primary' : ''}" data-mm-toggle-smart="${escapeHtml(kp.name)}">${isSmartPinned ? '✓ 已选为组卷重点' : '+ 勾选为组卷重点'}</button>
            <button type="button" class="btn btn-sm btn-blue" data-mm-add-leaf-paper="${escapeHtml(kp.name)}">+ 加入试题篮</button>
            <button type="button" class="btn btn-sm" data-mm-close-leaf>收起详情</button>
          </div>
        </div>
        <div class="mm-detail-q-list question-list">
          ${visibleQs.map((q, i) => buildQuestionCardHTML(q, i + 1)).join('')}
        </div>
        ${
          kp.qs.length > limit
            ? `
              <div class="mm-detail-more">
                <button type="button" class="btn btn-sm" data-mm-show-all-qs>展开本考点其余 ${kp.qs.length - limit} 道真题（共 ${kp.qs.length} 道）</button>
                <button type="button" class="btn btn-sm btn-primary" data-mm-practice-kp="${escapeHtml(kp.name)}">进入真题练习专注刷题 →</button>
              </div>
            `
            : ''
        }
      </section>
    `;
  } else if (state.mode === 'branch' && activeChapterObj) {
    detailHtml = `
      <div class="mm-leaf-hint-bar">
        点击右侧任意一个知识点叶子，即可在此处展开对应的历年真题与知识点总结直达入口。
      </div>
    `;
  }

  containerEl.innerHTML = `
    <div class="mm-shell">
      ${topBarHtml}
      ${stageHtml}
      ${detailHtml}
    </div>
  `;

  const stageEl = containerEl.querySelector('#mm-stage');
  if (stageEl) {
    attachStageObserver(stageEl);
  }
}
