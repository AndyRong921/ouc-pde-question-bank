/**
 * Main Application Controller for:
 * 中国海洋大学《数学物理方程》历年真题库与智能组卷系统
 */

import { generateXeLaTeX, toChineseNumber } from './latexGenerator.js';
import { escapeHtml, renderMathHTML } from './mathRenderer.js';
import { store } from './store.js';
import { groupPaperSections, renderPaginatedExam, TYPE_ORDER } from './examPreview.js';
import {
  fetchProtectedQuestionBank,
  fetchTopWrongQuestions,
  getSupabase,
  isValidOucEmail
} from './supabaseClient.js';
import {
  initAuthUI,
  openPasswordResetModal,
  showAuthChecking,
  showAuthPortal,
  showMainAppShell
} from './authUI.js';

const LOCAL_LATEX_URL = 'http://127.0.0.1:8765';
const PAGE_SIZE = 15;

// ---- Global App Runtime State ----
let ALL_PAPERS = [];
let ALL_QUESTIONS = [];
let QUESTION_BY_ID = new Map();
let CHAPTER_KP_TREE = []; // [{ chapter, count, kps: [{ name, count }] }]
let ALL_TYPES = [];

let activeTab = 'practice';
let knowledgeSubTab = 'map'; // 'map' | 'top-wrong' | 'top-freq'
let campusTopWrong = null;   // null = not loaded yet, array = [{ question_id, wrong_count }]
let campusTopWrongLoading = false;
let bankFromCache = false;
let practiceMode = 'list'; // 'list' | 'focus'
let focusIndex = 0;
let currentPage = 1;
let revealedIds = new Set();
let allExpandedOnPage = false;

let filterState = {
  search: '',
  type: 'ALL',
  paper: 'ALL',
  status: 'ALL',
  chapter: 'ALL',
  kp: 'ALL',
  dedupe: false,
  shuffle: false
};
let shuffleSeed = 1;

let wrongFilter = { chapter: 'ALL', type: 'ALL' };
let smartSelectedKPs = new Set();
let previewMode = 'blank'; // 'blank' | 'answer'
let previewZoom = window.innerWidth <= 860 ? 'auto' : 0.85;
let localLatexAvailable = false;
let eventsBound = false;
let activeUserId = null;
let bankLoaded = false;

function computeEffectiveZoom() {
  if (previewZoom !== 'auto') return Number(previewZoom) || 0.85;
  const wrap = document.querySelector('.preview-canvas-wrap');
  const availW = (wrap ? wrap.clientWidth : window.innerWidth) - 24;
  // A4 width at 96dpi is ~794px
  return Math.max(0.36, Math.min(1, availW / 794));
}

function applyPreviewScale() {
  const inner = document.getElementById('a4-preview-container');
  const wrap = document.querySelector('.preview-canvas-wrap');
  if (!inner) return;
  const scale = computeEffectiveZoom();
  inner.style.transform = `scale(${scale})`;
  inner.style.transformOrigin = 'top left';
  // Center horizontally when scaled sheet fits within viewport; adjust height so no giant empty gap remains
  const sheet = inner.querySelector('.a4-sheet');
  if (sheet && wrap) {
    const scaledW = sheet.offsetWidth * scale;
    const availW = Math.max(0, wrap.clientWidth - 20);
    const offsetX = scaledW < availW ? Math.floor((availW - scaledW) / 2) : 0;
    inner.style.marginLeft = `${offsetX}px`;
    inner.style.height = `${Math.ceil(inner.scrollHeight * scale)}px`;
  } else {
    inner.style.marginLeft = '0';
    inner.style.height = 'auto';
  }
}

// ---- Dark Mode Theme Manager ----
const THEME_STORAGE_KEY = 'ouc_pde_theme';

function applyTheme(theme) {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.dataset.theme = 'dark';
  } else {
    delete document.documentElement.dataset.theme;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch {
    // ignore
  }
  const metaColor = document.getElementById('meta-theme-color');
  if (metaColor) metaColor.setAttribute('content', isDark ? '#0b1120' : '#0c2340');

  document.querySelectorAll('[data-toggle-theme]').forEach(btn => {
    if (btn.classList.contains('auth-theme-fab')) {
      btn.textContent = isDark ? '☀️ 浅色模式' : '🌙 护眼模式';
    } else {
      btn.textContent = isDark ? '☀️' : '🌙';
    }
    btn.title = isDark ? '切换为浅色纸张模式' : '切换为深色护眼模式（熬夜刷题推荐）';
  });
}

function initThemeToggle() {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  applyTheme(current);
  document.querySelectorAll('[data-toggle-theme]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      showToast(next === 'dark' ? '🌙 已开启深色护眼模式（导出 PDF 仍保持白纸蓝字）' : '☀️ 已切换为浅色纸张模式');
    });
  });
}

// ---- Utilities ----
function showToast(msg, duration = 2800) {
  const wrap = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, duration);
}

function normalizeForDedupe(stem) {
  return String(stem || '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。；：、,.?!？！（）()【】\[\]“”"']/g, '');
}

function seededShuffle(arr, seed) {
  const copy = arr.slice();
  let s = seed;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function stripLatexPreview(text, maxLen = 48) {
  const clean = String(text || '')
    .replace(/\$\$[\s\S]*?\$\$/g, ' [公式] ')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\varphi|\\phi/g, 'φ')
    .replace(/\\psi/g, 'ψ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\Gamma/g, 'Γ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\pi/g, 'π')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\partial/g, '∂')
    .replace(/\\in\b/g, '∈')
    .replace(/\\to\b|\\rightarrow/g, '→')
    .replace(/\\infty/g, '∞')
    .replace(/\\le\b|\\leq/g, '≤')
    .replace(/\\ge\b|\\geq/g, '≥')
    .replace(/\\neq/g, '≠')
    .replace(/\\cdot/g, '·')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > maxLen ? clean.slice(0, maxLen) + '…' : clean;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

function waitForKatex(maxMs = 3000) {
  return new Promise(resolve => {
    if (window.katex) return resolve(true);
    const start = Date.now();
    const timer = setInterval(() => {
      if (window.katex || Date.now() - start > maxMs) {
        clearInterval(timer);
        resolve(Boolean(window.katex));
      }
    }, 60);
  });
}

async function checkLocalLatexServer() {
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 900);
    const res = await fetch(`${LOCAL_LATEX_URL}/health`, { signal: ctrl.signal });
    clearTimeout(tid);
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok) {
        localLatexAvailable = true;
        const pill = document.getElementById('latex-engine-pill');
        const label = document.getElementById('latex-engine-label');
        pill.classList.add('connected');
        label.textContent = '本地 XeLaTeX 后台已连接';
      }
    }
  } catch {
    localLatexAvailable = false;
  }
}

// ---- Data Loading & Indexing (RLS-protected Supabase DB + Versioned IndexedDB Cache) ----
async function loadQuestionBank({ forceRefresh = false } = {}) {
  const data = await fetchProtectedQuestionBank({ forceRefresh });
  bankFromCache = Boolean(data.fromCache);
  ALL_PAPERS = (data.papers || []).slice().sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    return String(a.variant).localeCompare(String(b.variant));
  });

  QUESTION_BY_ID = new Map();
  // Flatten questions and attach paper metadata + duplicate frequency stats
  const flat = [];
  const freqMap = new Map();
  ALL_PAPERS.forEach(paper => {
    (paper.questions || []).forEach(q => {
      const item = {
        ...q,
        paper_id: paper.paper_id,
        year: paper.year,
        semester: paper.semester,
        variant: paper.variant,
        college: paper.college || '',
        paper_title: paper.paper_title,
        _normKey: normalizeForDedupe(q.stem)
      };
      flat.push(item);
      if (!freqMap.has(item._normKey)) freqMap.set(item._normKey, []);
      freqMap.get(item._normKey).push(paper.paper_id);
    });
  });

  flat.forEach(q => {
    const appearances = Array.from(new Set(freqMap.get(q._normKey) || []));
    q._appearances = appearances;
    q._freq = appearances.length;
    QUESTION_BY_ID.set(q.id, q);
  });
  ALL_QUESTIONS = flat;

  // Build Chapter -> Knowledge Point taxonomy tree preserving logical order
  const chapterOrder = [
    '绪论与方程分类与定解问题',
    '波动方程（双曲型方程）',
    '热传导方程（抛物型方程）',
    '调和方程（椭圆型方程）',
    '分离变量法与特殊方程求解',
    '积分变换法'
  ];
  const chMap = new Map();
  ALL_QUESTIONS.forEach(q => {
    const ch = q.chapter || '其他专题';
    if (!chMap.has(ch)) chMap.set(ch, { count: 0, kps: new Map() });
    const entry = chMap.get(ch);
    entry.count++;
    (q.knowledge_points || []).forEach(kp => {
      entry.kps.set(kp, (entry.kps.get(kp) || 0) + 1);
    });
  });

  CHAPTER_KP_TREE = Array.from(chMap.keys())
    .sort((a, b) => {
      const ia = chapterOrder.indexOf(a);
      const ib = chapterOrder.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(ch => {
      const entry = chMap.get(ch);
      const kps = Array.from(entry.kps.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));
      return { chapter: ch, count: entry.count, kps };
    });

  // Build question types sorted in exam order
  const typeCounts = new Map();
  ALL_QUESTIONS.forEach(q => {
    const t = q.question_type || '解答题';
    typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
  });
  ALL_TYPES = Array.from(typeCounts.entries())
    .sort((a, b) => {
      const ia = TYPE_ORDER.indexOf(a[0]);
      const ib = TYPE_ORDER.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(([name, count]) => ({ name, count }));
}

// ---- Filtering Pipeline ----
function getFilteredQuestions() {
  const kw = filterState.search.trim().toLowerCase();
  let list = ALL_QUESTIONS.filter(q => {
    if (filterState.type !== 'ALL' && q.question_type !== filterState.type) return false;
    if (filterState.paper === 'RECENT_5') {
      if (q.year < 2020) return false;
    } else if (filterState.paper !== 'ALL' && q.paper_id !== filterState.paper) {
      return false;
    }
    if (filterState.chapter !== 'ALL' && q.chapter !== filterState.chapter) return false;
    if (filterState.kp !== 'ALL' && !(q.knowledge_points || []).includes(filterState.kp)) return false;

    if (filterState.status === 'UNMASTERED' && store.isMastered(q.id)) return false;
    if (filterState.status === 'MASTERED' && !store.isMastered(q.id)) return false;
    if (filterState.status === 'WRONG' && !store.isWrong(q.id)) return false;
    if (filterState.status === 'AI_COMPLETED' && q.answer_source !== 'ai_completed') return false;
    if (filterState.status === 'OFFICIAL_FIXED' && q.answer_source !== 'official_fixed') return false;

    if (kw) {
      const hay = `${q.paper_title} ${q.paper_id} ${q.question_type} ${q.chapter} ${(q.knowledge_points || []).join(' ')} ${q.stem} ${q.answer}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  if (filterState.dedupe) {
    const seen = new Set();
    list = list.filter(q => {
      if (seen.has(q._normKey)) return false;
      seen.add(q._normKey);
      return true;
    });
  }

  if (filterState.shuffle) {
    list = seededShuffle(list, shuffleSeed);
  }

  return list;
}

// ---- Global Stats & Badges Update ----
function updateGlobalStats() {
  const wrongCount = store.getWrongIds().length;
  const masteredCount = store.getMasteredCount();
  const basketItems = store.state.paperItems;
  const basketScore = basketItems.reduce((s, it) => s + (Number(it.score) || 0), 0);

  document.getElementById('badge-total').textContent = String(ALL_QUESTIONS.length);
  document.getElementById('badge-wrong').textContent = String(wrongCount);
  document.getElementById('badge-paper').textContent = String(basketItems.length);

  document.getElementById('stat-papers').innerHTML = `${ALL_PAPERS.length}<small>套</small>`;
  document.getElementById('stat-questions').innerHTML = `${ALL_QUESTIONS.length}<small>道</small>`;
  document.getElementById('stat-mastered').innerHTML = `${masteredCount}<small>道</small>`;
  document.getElementById('stat-wrong').innerHTML = `${wrongCount}<small>道</small>`;
  document.getElementById('stat-basket').innerHTML = `${basketItems.length}<small>题 · ${basketScore}分</small>`;
}

// ---- Sidebar Filters Rendering ----
function renderFilterSidebar() {
  // 1. Question Types
  const typeWrap = document.getElementById('filter-type-chips');
  let chipsHtml = `<button class="filter-chip ${filterState.type === 'ALL' ? 'active' : ''}" data-type="ALL">全部 <span class="chip-cnt">${ALL_QUESTIONS.length}</span></button>`;
  ALL_TYPES.forEach(t => {
    chipsHtml += `<button class="filter-chip ${filterState.type === t.name ? 'active' : ''}" data-type="${escapeHtml(t.name)}">${escapeHtml(t.name)} <span class="chip-cnt">${t.count}</span></button>`;
  });
  typeWrap.innerHTML = chipsHtml;

  // 2. Papers Dropdown
  const paperSel = document.getElementById('filter-paper-select');
  const prevVal = filterState.paper;
  paperSel.innerHTML = `
    <option value="ALL">全部试卷（共 ${ALL_PAPERS.length} 套）</option>
    <option value="RECENT_5">🔥 近 5 年真题（2020–2024）</option>
  ` + ALL_PAPERS.map(p =>
    `<option value="${escapeHtml(p.paper_id)}">${escapeHtml(p.year)} 秋季 ${escapeHtml(p.variant)}卷${p.college ? ' · ' + escapeHtml(p.college) : ''} (${p.questions.length}题)</option>`
  ).join('');
  paperSel.value = prevVal;

  // 3. Knowledge Point Tree
  const treeWrap = document.getElementById('filter-kp-tree');
  treeWrap.innerHTML = CHAPTER_KP_TREE.map(ch => {
    const chActive = filterState.chapter === ch.chapter && filterState.kp === 'ALL';
    const subHtml = ch.kps.map(kp => `
      <button class="kp-item-btn ${filterState.kp === kp.name ? 'active' : ''}" data-kp="${escapeHtml(kp.name)}">
        <span>${escapeHtml(kp.name)}</span>
        <span class="kp-cnt">${kp.count}</span>
      </button>
    `).join('');
    return `
      <div class="kp-tree-chapter">
        <button class="kp-chapter-btn ${chActive ? 'active' : ''}" data-chapter="${escapeHtml(ch.chapter)}">
          <span>${escapeHtml(ch.chapter)}</span>
          <span style="font-size:11px;opacity:0.7;">${ch.count}</span>
        </button>
        <div class="kp-sub-list">${subHtml}</div>
      </div>
    `;
  }).join('');

  // Populate Wrong View filters too
  const wCh = document.getElementById('wrong-chapter-filter');
  wCh.innerHTML = `<option value="ALL">全部章节</option>` + CHAPTER_KP_TREE.map(c =>
    `<option value="${escapeHtml(c.chapter)}">${escapeHtml(c.chapter)}</option>`
  ).join('');
  wCh.value = wrongFilter.chapter;

  const wTy = document.getElementById('wrong-type-filter');
  wTy.innerHTML = `<option value="ALL">全部题型</option>` + ALL_TYPES.map(t =>
    `<option value="${escapeHtml(t.name)}">${escapeHtml(t.name)}</option>`
  ).join('');
  wTy.value = wrongFilter.type;
}

// ---- Single Question Card Renderer ----
function buildQuestionCardHTML(q, displayIndex) {
  const isRevealed = revealedIds.has(q.id);
  const isWrong = store.isWrong(q.id);
  const isMastered = store.isMastered(q.id);
  const isInPaper = store.isInPaper(q.id);
  const note = store.getNote(q.id);

  let sourceBadge = '';
  if (q.answer_source === 'ai_completed') {
    sourceBadge = `<span class="badge badge-source-ai" title="原参考答案略写或仅标明见教材，已为您补全完整推导过程">✦ 已补全完整解答</span>`;
  } else if (q.answer_source === 'official_fixed') {
    sourceBadge = `<span class="badge badge-source-fixed" title="原参考答案存在笔误，已给出正确推导并附勘误说明">⚠ 已勘误原答案</span>`;
  }

  const freqBadge = q._freq > 1
    ? `<span class="badge badge-freq" title="相同考题出现在：${escapeHtml(q._appearances.join('、'))}">🔥 历年考过 ${q._freq} 次</span>`
    : '';

  const kpBadges = (q.knowledge_points || [])
    .map(kp => `<span class="badge badge-kp" data-jump-kp="${escapeHtml(kp)}" title="点击按此知识点专项练习"># ${escapeHtml(kp)}</span>`)
    .join('');

  const sectionLabel = q.section_label ? `${q.section_label}、` : '';

  const answerSectionHTML = isRevealed ? `
    <div class="q-answer-panel">
      <div class="q-answer-header">
        <span class="q-answer-title">📖 参考答案与完整解析</span>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          ${sourceBadge}
          <button class="btn btn-sm btn-wrong ${isWrong ? 'active' : ''}" data-act="wrong" data-id="${escapeHtml(q.id)}">
            ${isWrong ? '★ 已在错题库' : '☆ 觉得较难？加入错题库'}
          </button>
        </div>
      </div>
      <div class="q-answer-body">${renderMathHTML(q.answer)}</div>
      ${q.answer_note ? `<div class="q-answer-note">💡 ${renderMathHTML(q.answer_note)}</div>` : ''}
      <div class="q-note-box">
        <div style="font-size:12px;font-weight:600;color:var(--text-secondary);margin-bottom:4px;">✏️ 我的解题笔记（自动保存）</div>
        <textarea data-note-id="${escapeHtml(q.id)}" placeholder="记录易错点、公式口诀或老师强调的考点...">${escapeHtml(note)}</textarea>
      </div>
    </div>
  ` : '';

  return `
    <article class="q-card ${isWrong ? 'is-wrong' : ''} ${isMastered ? 'is-mastered' : ''}" data-qid="${escapeHtml(q.id)}">
      <div class="q-card-header">
        <div class="q-meta-badges">
          <span class="badge badge-paper">${escapeHtml(q.year)} 秋季 ${escapeHtml(q.variant)}卷</span>
          <span class="badge badge-type">${escapeHtml(sectionLabel)}${escapeHtml(q.question_type)} · 第${q.question_number}题</span>
          ${q.score ? `<span class="badge badge-score">${q.score} 分</span>` : ''}
          ${freqBadge}
          ${kpBadges}
        </div>
        <span style="font-size:12px;color:var(--text-muted);">#${displayIndex}</span>
      </div>

      <div class="q-stem">${renderMathHTML(q.stem)}</div>

      <div class="q-actions-bar">
        <button class="btn btn-answer-reveal ${isRevealed ? 'open' : ''}" data-act="reveal" data-id="${escapeHtml(q.id)}">
          ${isRevealed ? '▲ 隐藏参考答案' : '👁 点击查看答案'}
        </button>

        <div class="q-actions-right">
          <button class="btn btn-sm btn-wrong ${isWrong ? 'active' : ''}" data-act="wrong" data-id="${escapeHtml(q.id)}">
            ${isWrong ? '★ 已入错题库' : '☆ 加入错题库'}
          </button>
          <button class="btn btn-sm btn-mastered ${isMastered ? 'active' : ''}" data-act="mastered" data-id="${escapeHtml(q.id)}">
            ${isMastered ? '✓ 已掌握' : '○ 标记掌握'}
          </button>
          <button class="btn btn-sm btn-paper ${isInPaper ? 'active' : ''}" data-act="paper" data-id="${escapeHtml(q.id)}">
            ${isInPaper ? '✓ 已选入组卷' : '+ 选入组卷'}
          </button>
        </div>
      </div>

      ${answerSectionHTML}
    </article>
  `;
}

// ---- Render Practice View ----
function renderPracticeView() {
  const filtered = getFilteredQuestions();
  document.getElementById('filtered-count').textContent = String(filtered.length);

  // Active filter pills
  const pills = [];
  if (filterState.type !== 'ALL') pills.push(`题型：${filterState.type}`);
  if (filterState.paper === 'RECENT_5') pills.push('近5年真题');
  else if (filterState.paper !== 'ALL') pills.push(`试卷：${filterState.paper}`);
  if (filterState.chapter !== 'ALL') pills.push(`章节：${filterState.chapter}`);
  if (filterState.kp !== 'ALL') pills.push(`知识点：${filterState.kp}`);
  document.getElementById('active-filter-pills').innerHTML = pills
    .map(p => `<span class="badge badge-type">${escapeHtml(p)}</span>`)
    .join('');

  // Update mobile filter trigger badge
  const mBadge = document.getElementById('mobile-filter-badge');
  const mApplyBtn = document.getElementById('btn-apply-mobile-filter');
  if (mBadge) {
    if (pills.length > 0 || filterState.status !== 'ALL' || filterState.search.trim()) {
      const cnt = pills.length + (filterState.status !== 'ALL' ? 1 : 0) + (filterState.search.trim() ? 1 : 0);
      mBadge.textContent = `(${cnt})`;
      mBadge.classList.remove('hidden');
    } else {
      mBadge.classList.add('hidden');
    }
  }
  if (mApplyBtn) {
    mApplyBtn.textContent = `查看筛选结果（共 ${filtered.length} 题）`;
  }

  const container = document.getElementById('practice-content');
  const pagBar = document.getElementById('practice-pagination');
  const toggleAllBtn = document.getElementById('btn-toggle-all-answers');

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div style="font-size:36px;">🔍</div>
        <h3>没有找到符合条件的试题</h3>
        <p>请尝试放宽筛选条件，或点击左侧「重置全部」查看全部真题。</p>
      </div>
    `;
    pagBar.innerHTML = '';
    return;
  }

  if (practiceMode === 'focus') {
    toggleAllBtn.style.display = 'none';
    pagBar.innerHTML = '';
    if (focusIndex >= filtered.length) focusIndex = filtered.length - 1;
    if (focusIndex < 0) focusIndex = 0;
    const q = filtered[focusIndex];
    const pct = Math.round(((focusIndex + 1) / filtered.length) * 100);

    container.innerHTML = `
      <div class="focus-card-shell">
        <div class="focus-progress-bar">
          <span>专注刷题进度：<strong>${focusIndex + 1}</strong> / ${filtered.length}</span>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          <span>${pct}%</span>
        </div>
        ${buildQuestionCardHTML(q, focusIndex + 1)}
        <div class="focus-nav-bar">
          <button class="btn" id="focus-prev" ${focusIndex === 0 ? 'disabled' : ''}>← 上一题</button>
          <div class="kbd-hints">
            <span><kbd class="kbd">Space</kbd> 显隐答案</span>
            <span><kbd class="kbd">←</kbd>/<kbd class="kbd">→</kbd> 切题</span>
            <span><kbd class="kbd">W</kbd> 错题库</span>
            <span><kbd class="kbd">S</kbd> 掌握</span>
            <span><kbd class="kbd">P</kbd> 选入组卷</span>
          </div>
          <button class="btn btn-primary" id="focus-next" ${focusIndex === filtered.length - 1 ? 'disabled' : ''}>下一题 →</button>
        </div>
      </div>
    `;
  } else {
    toggleAllBtn.style.display = '';
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = filtered.slice(start, start + PAGE_SIZE);

    allExpandedOnPage = pageItems.every(q => revealedIds.has(q.id));
    toggleAllBtn.textContent = allExpandedOnPage ? '隐藏本页全部答案' : '展开本页全部答案';

    container.innerHTML = `<div class="question-list">${pageItems.map((q, idx) => buildQuestionCardHTML(q, start + idx + 1)).join('')}</div>`;

    if (totalPages > 1) {
      let pagHtml = `<button class="btn btn-sm" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}>上一页</button>`;
      for (let p = 1; p <= totalPages; p++) {
        if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2) {
          pagHtml += `<button class="btn btn-sm ${p === currentPage ? 'btn-primary' : ''}" data-page="${p}">${p}</button>`;
        } else if (Math.abs(p - currentPage) === 3) {
          pagHtml += `<span style="color:var(--text-muted);padding:0 4px;">…</span>`;
        }
      }
      pagHtml += `<button class="btn btn-sm" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}>下一页</button>`;
      pagBar.innerHTML = pagHtml;
    } else {
      pagBar.innerHTML = '';
    }
  }
}

// ---- Render Knowledge Map & Campus Top 20 Leaderboard ----
async function loadCampusTopWrong(force = false) {
  if (campusTopWrongLoading) return;
  if (campusTopWrong !== null && !force) return;
  campusTopWrongLoading = true;
  renderKnowledgeSection();
  try {
    campusTopWrong = await fetchTopWrongQuestions(20);
  } catch (err) {
    console.warn('Failed to load campus top wrong questions:', err);
    campusTopWrong = [];
    showToast('全校高频错题榜加载失败，请稍后重试');
  } finally {
    campusTopWrongLoading = false;
    if (activeTab === 'knowledge') renderKnowledgeSection();
  }
}

function getTopFrequentExamQuestions(limit = 20) {
  const seen = new Set();
  const unique = [];
  for (const q of ALL_QUESTIONS) {
    if (seen.has(q._normKey)) continue;
    seen.add(q._normKey);
    if (q._freq >= 2) unique.push(q);
  }
  unique.sort((a, b) => b._freq - a._freq || b.year - a.year);
  return unique.slice(0, limit);
}

function renderMedalLabel(rank) {
  if (rank === 1) return `<span class="lb-rank-medal top1">🥇 TOP 1</span>`;
  if (rank === 2) return `<span class="lb-rank-medal top2">🥈 TOP 2</span>`;
  if (rank === 3) return `<span class="lb-rank-medal top3">🥉 TOP 3</span>`;
  return `<span class="lb-rank-medal">#${rank}</span>`;
}

function renderKnowledgeSection() {
  const mapGrid = document.getElementById('kp-dashboard-grid');
  const lbPanel = document.getElementById('campus-leaderboard-panel');
  const refreshBtn = document.getElementById('btn-refresh-top-wrong');
  const addTopBtn = document.getElementById('btn-top-to-paper');

  document.querySelectorAll('#knowledge-subtab-switch button').forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === knowledgeSubTab);
  });

  if (knowledgeSubTab === 'map') {
    mapGrid.classList.remove('hidden');
    lbPanel.classList.add('hidden');
    refreshBtn.classList.add('hidden');
    addTopBtn.classList.add('hidden');
    renderKnowledgeDashboard();
    return;
  }

  mapGrid.classList.add('hidden');
  lbPanel.classList.remove('hidden');
  refreshBtn.classList.toggle('hidden', knowledgeSubTab !== 'top-wrong');

  if (knowledgeSubTab === 'top-wrong') {
    if (campusTopWrong === null || campusTopWrongLoading) {
      addTopBtn.classList.add('hidden');
      lbPanel.innerHTML = `
        <div class="empty-state">
          <div class="spinner"></div>
          <h3>正在汇总全校匿名高频错题榜...</h3>
        </div>
      `;
      if (campusTopWrong === null && !campusTopWrongLoading) loadCampusTopWrong(false);
      return;
    }

    const validRows = campusTopWrong
      .map(row => ({ ...row, question: QUESTION_BY_ID.get(row.question_id) }))
      .filter(r => Boolean(r.question));

    addTopBtn.classList.toggle('hidden', validRows.length === 0);

    if (!validRows.length) {
      lbPanel.innerHTML = `
        <div class="empty-state">
          <div style="font-size:40px;">🔥</div>
          <h3>全校高频错题榜虚位以待</h3>
          <p>该榜单完全匿名统计全校同学在「真题练习」中标为「☆ 加入错题库」的 Top 20 难题（绝不显示任何个人信息）。<br>现在快去刷题收藏你觉得难的题，或者先切到右侧 <strong>「📈 历年高频真题 Top 20」</strong> 刷历年反复考过的原题！</p>
          <button class="btn btn-primary" id="btn-switch-top-freq" style="margin-top:8px;">查看历年高频真题 Top 20 →</button>
        </div>
      `;
      return;
    }

    const maxCnt = Math.max(1, validRows[0].wrong_count);
    lbPanel.innerHTML = `
      <div class="leaderboard-intro">
        <span>🔥 <strong>全校匿名高频错题榜 Top ${validRows.length}</strong> · 实时汇总海大同学们最常加入错题库的难题，考前冲刺优先攻克！</span>
        <span style="font-size:12px;color:var(--text-muted);">🔒 仅聚合匿名人数，严格保护个人隐私</span>
      </div>
      <div class="leaderboard-list">
        ${validRows.map((row, idx) => {
          const pct = Math.max(12, Math.round((row.wrong_count / maxCnt) * 100));
          return `
            <div class="lb-item-wrap">
              <div class="lb-rank-bar">
                ${renderMedalLabel(idx + 1)}
                <div class="lb-heat-wrap">
                  <div class="lb-heat-track"><div class="lb-heat-fill" style="width:${pct}%"></div></div>
                  <span class="lb-heat-label">🔥 ${row.wrong_count} 位同学标为难题</span>
                </div>
              </div>
              ${buildQuestionCardHTML(row.question, idx + 1)}
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (knowledgeSubTab === 'top-freq') {
    const topFreq = getTopFrequentExamQuestions(20);
    addTopBtn.classList.toggle('hidden', topFreq.length === 0);
    const maxFreq = Math.max(1, topFreq[0]?._freq || 1);
    lbPanel.innerHTML = `
      <div class="leaderboard-intro">
        <span>📈 <strong>历年真题重复考频 Top ${topFreq.length}</strong> · 统计 2007–2024 共 ${ALL_PAPERS.length} 套期末真题中反复出现的原题，必背必拿分！</span>
      </div>
      <div class="leaderboard-list">
        ${topFreq.map((q, idx) => {
          const pct = Math.max(15, Math.round((q._freq / maxFreq) * 100));
          return `
            <div class="lb-item-wrap">
              <div class="lb-rank-bar">
                ${renderMedalLabel(idx + 1)}
                <div class="lb-heat-wrap">
                  <div class="lb-heat-track"><div class="lb-heat-fill" style="width:${pct}%"></div></div>
                  <span class="lb-heat-label">📚 历年考过 ${q._freq} 次（${escapeHtml(q._appearances.slice(0, 4).join('、'))}${q._appearances.length > 4 ? ' 等' : ''}）</span>
                </div>
              </div>
              ${buildQuestionCardHTML(q, idx + 1)}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
}

function renderKnowledgeDashboard() {
  const grid = document.getElementById('kp-dashboard-grid');
  grid.innerHTML = CHAPTER_KP_TREE.map(ch => {
    const rows = ch.kps.map(kp => {
      const qs = ALL_QUESTIONS.filter(q => (q.knowledge_points || []).includes(kp.name));
      const mastered = qs.filter(q => store.isMastered(q.id)).length;
      const wrong = qs.filter(q => store.isWrong(q.id)).length;
      const isChecked = smartSelectedKPs.has(kp.name);
      return `
        <div class="kp-stat-row" data-open-kp="${escapeHtml(kp.name)}">
          <div style="min-width:0;flex:1;">
            <div class="kp-stat-name">${escapeHtml(kp.name)}</div>
            <div class="kp-stat-sub">已掌握 ${mastered}/${kp.count}${wrong ? ` · 错题 ${wrong}` : ''}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="kp-heat-pill ${kp.count >= 15 ? 'hot' : ''}">${kp.count} 题</span>
            <button class="btn btn-sm ${isChecked ? 'btn-primary' : ''}" data-toggle-smart-kp="${escapeHtml(kp.name)}" title="勾选为一键组卷的老师重点">
              ${isChecked ? '✓ 已选重点' : '+ 重点'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="chapter-card">
        <div class="chapter-card-head">
          <h3>${escapeHtml(ch.chapter)}</h3>
          <span class="badge badge-type">共 ${ch.count} 题</span>
        </div>
        <div class="kp-row-list">${rows}</div>
      </div>
    `;
  }).join('');
}

// ---- Render Wrong Bank View ----
function renderWrongView() {
  const allWrong = store.getWrongIds()
    .map(id => QUESTION_BY_ID.get(id))
    .filter(Boolean);

  const filtered = allWrong.filter(q => {
    if (wrongFilter.chapter !== 'ALL' && q.chapter !== wrongFilter.chapter) return false;
    if (wrongFilter.type !== 'ALL' && q.question_type !== wrongFilter.type) return false;
    return true;
  });

  document.getElementById('wrong-count-label').textContent = String(allWrong.length);
  const wrap = document.getElementById('wrong-list-container');

  if (!allWrong.length) {
    wrap.innerHTML = `
      <div class="empty-state">
        <div style="font-size:40px;">⭐</div>
        <h3>错题库目前空空如也</h3>
        <p>在「真题练习」中看完答案觉得有难度的题目，点击「☆ 加入错题库」即可收集到这里重点攻克，并支持一键生成错题强化模拟卷。</p>
      </div>
    `;
    return;
  }

  if (!filtered.length) {
    wrap.innerHTML = `<div class="empty-state"><p>当前章节/题型筛选下暂无错题。</p></div>`;
    return;
  }

  wrap.innerHTML = filtered.map((q, idx) => buildQuestionCardHTML(q, idx + 1)).join('');
}

// ---- Exam Paper Builder View ----
function syncBuilderConfigInputs() {
  const cfg = store.state.paperConfig;
  document.getElementById('cfg-title').value = cfg.title || '';
  document.getElementById('cfg-year').value = cfg.year || '2026';
  document.getElementById('cfg-semester').value = cfg.semester || '秋';
  document.getElementById('cfg-subject').value = cfg.subject || '数学物理方程';
  document.getElementById('cfg-college').value = cfg.college || '海德学院';
  document.getElementById('cfg-paperType').value = cfg.paperType || '';
  document.getElementById('cfg-author').value = cfg.author || '';
  document.getElementById('cfg-reviewer').value = cfg.reviewer || '';
  document.getElementById('cfg-stationery').value = cfg.stationery || '无';
  document.getElementById('cfg-answerBadge').checked = cfg.answerBadge !== false;
}

function renderSmartKPCheckboxes() {
  const box = document.getElementById('smart-kp-list');
  box.innerHTML = CHAPTER_KP_TREE.map(ch => {
    const items = ch.kps.map(kp => `
      <label class="smart-kp-check">
        <input type="checkbox" value="${escapeHtml(kp.name)}" ${smartSelectedKPs.has(kp.name) ? 'checked' : ''}>
        <span style="flex:1;">${escapeHtml(kp.name)}</span>
        <span style="font-size:11px;color:var(--text-muted);">${kp.count}题</span>
      </label>
    `).join('');
    return `<div style="font-size:11.5px;font-weight:700;color:var(--navy-800);margin:6px 0 2px 0;">${escapeHtml(ch.chapter)}</div>${items}`;
  }).join('');
}

function renderBuilderBasketAndPreview() {
  const sections = groupPaperSections(store.state.paperItems, QUESTION_BY_ID);
  const totalScore = store.state.paperItems.reduce((s, it) => s + (Number(it.score) || 0), 0);
  const scorePill = document.getElementById('builder-total-score');
  scorePill.textContent = `共 ${store.state.paperItems.length} 题 · 总分 ${totalScore} 分`;
  scorePill.classList.toggle('warn', totalScore !== 100 && store.state.paperItems.length > 0);

  // Basket list
  const listEl = document.getElementById('builder-basket-list');
  if (!sections.length) {
    listEl.innerHTML = `<div style="text-align:center;padding:18px 8px;color:var(--text-muted);font-size:13px;">尚未添加试题，请使用上方「一键智能组卷」或去题库挑选。</div>`;
  } else {
    listEl.innerHTML = sections.map((sec, sIdx) => {
      const secTotal = sec.items.reduce((a, b) => a + b.score, 0);
      const rows = sec.items.map((it, qIdx) => `
        <div class="basket-item">
          <div class="basket-item-info">
            <div class="basket-item-stem">${qIdx + 1}. ${escapeHtml(stripLatexPreview(it.question.stem, 40))}</div>
            <div class="basket-item-meta">${escapeHtml(it.question.paper_id)} · ${(it.question.knowledge_points || [])[0] || ''}</div>
          </div>
          <input type="number" class="basket-score-input" min="1" max="50" value="${it.score}" data-basket-score="${escapeHtml(it.question.id)}" title="修改本题分值">
          <button class="basket-mini-btn" data-basket-act="up" data-id="${escapeHtml(it.question.id)}" title="上移">↑</button>
          <button class="basket-mini-btn" data-basket-act="down" data-id="${escapeHtml(it.question.id)}" title="下移">↓</button>
          <button class="basket-mini-btn" data-basket-act="swap" data-id="${escapeHtml(it.question.id)}" title="换一道同题型/同知识点真题">换</button>
          <button class="basket-mini-btn" data-basket-act="del" data-id="${escapeHtml(it.question.id)}" title="移出试卷" style="color:var(--rose-600);">×</button>
        </div>
      `).join('');
      return `
        <div class="basket-sec-group">
          <div class="basket-sec-title">${toChineseNumber(sIdx + 1)}、${escapeHtml(sec.typeName)}（${sec.items.length}题，共${secTotal}分）</div>
          ${rows}
        </div>
      `;
    }).join('');
  }

  // Saved papers history
  const saved = store.state.savedPapers || [];
  document.getElementById('saved-papers-count').textContent = `${saved.length} 套`;
  const savedWrap = document.getElementById('saved-papers-list');
  if (!saved.length) {
    savedWrap.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted);text-align:center;padding:10px 0;">点击右侧「保存并递增卷号」后，历史模拟试卷会保存在这里。</div>`;
  } else {
    savedWrap.innerHTML = saved.map(rec => {
      const dt = new Date(rec.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      const sum = rec.items.reduce((a, b) => a + (Number(b.score) || 0), 0);
      return `
        <div class="saved-paper-row">
          <div style="min-width:0;flex:1;">
            <div class="saved-paper-title">${escapeHtml(rec.config.title)}</div>
            <div class="saved-paper-meta">${rec.items.length}题 · ${sum}分 · 保存于 ${dt}</div>
          </div>
          <div style="display:flex;gap:4px;">
            <button class="basket-mini-btn" data-saved-load="${escapeHtml(rec.uid)}">载入</button>
            <button class="basket-mini-btn" data-saved-del="${escapeHtml(rec.uid)}" style="color:var(--rose-600);">删</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Live A4 Paginated Preview
  const previewContainer = document.getElementById('a4-preview-container');
  previewContainer.style.height = 'auto';
  previewContainer.style.transform = 'none';
  previewContainer.style.marginLeft = '0';
  renderPaginatedExam(previewContainer, store.state.paperConfig, sections, previewMode === 'answer');
  requestAnimationFrame(() => applyPreviewScale());
}

// ---- Smart Paper Generation Algorithm ----
function runSmartGenerate({ preferWrong = false, preferRecent = true, kps = null, quotas = null } = {}) {
  const selectedKPs = kps !== null ? kps : smartSelectedKPs;
  const typeQuotas = quotas || {
    '简答题': Number(document.getElementById('quota-简答题').value) || 0,
    '解答题': Number(document.getElementById('quota-解答题').value) || 0,
    '计算题': Number(document.getElementById('quota-计算题').value) || 0,
    '证明题': Number(document.getElementById('quota-证明题').value) || 0,
    '综合题': Number(document.getElementById('quota-综合题').value) || 0
  };

  // Standard 2023A score distribution: 3*3=9, 5*6=30, 2*10=20, 2*10=20, 2*(10,11)=21 => 100!
  const defaultScoreMap = { '简答题': 3, '解答题': 6, '计算题': 10, '证明题': 10, '综合题': 10 };

  const picked = [];
  const usedNormKeys = new Set();
  const usedKPsCount = new Map();

  for (const [typeName, count] of Object.entries(typeQuotas)) {
    if (count <= 0) continue;
    let pool = ALL_QUESTIONS.filter(q => q.question_type === typeName);

    // Score every candidate so preferred knowledge points / wrong / recent rise to top with randomness
    const scored = pool.map(q => {
      const kpMatch = selectedKPs.size > 0
        ? (q.knowledge_points || []).some(k => selectedKPs.has(k))
        : true;
      let weight = Math.random() * 10;
      if (selectedKPs.size > 0 && kpMatch) weight += 100;
      if (preferWrong && store.isWrong(q.id)) weight += 60;
      if (preferRecent && q.year >= 2020) weight += 25;
      return { q, weight };
    });

    scored.sort((a, b) => b.weight - a.weight);

    let added = 0;
    for (const cand of scored) {
      if (added >= count) break;
      if (usedNormKeys.has(cand.q._normKey)) continue;
      // Encourage diversity across knowledge points when no narrow filter is selected
      const primaryKp = (cand.q.knowledge_points || [])[0] || '';
      if (selectedKPs.size === 0 && (usedKPsCount.get(primaryKp) || 0) >= 2 && scored.length > count * 2) {
        continue;
      }
      usedNormKeys.add(cand.q._normKey);
      usedKPsCount.set(primaryKp, (usedKPsCount.get(primaryKp) || 0) + 1);

      let sc = defaultScoreMap[typeName] || 10;
      // Replicate 2023A 100-point exact sum: when 综合题 has 2 questions, make them 10 and 11!
      if (typeName === '综合题' && count === 2 && added === 1 && typeQuotas['简答题'] === 3 && typeQuotas['解答题'] === 5 && typeQuotas['计算题'] === 2 && typeQuotas['证明题'] === 2) {
        sc = 11;
      }
      picked.push({ id: cand.q.id, score: sc, typeName });
      added++;
    }

    // Fallback pass if diversity check skipped too many
    if (added < count) {
      for (const cand of scored) {
        if (added >= count) break;
        if (usedNormKeys.has(cand.q._normKey)) continue;
        usedNormKeys.add(cand.q._normKey);
        picked.push({ id: cand.q.id, score: defaultScoreMap[typeName] || 10, typeName });
        added++;
      }
    }
  }

  if (!picked.length) {
    showToast('当前配比未抽取到题目，请调整题数。');
    return;
  }

  store.setPaperItems(picked);
  renderBuilderBasketAndPreview();
  const total = picked.reduce((a, b) => a + b.score, 0);
  showToast(`已生成 ${picked.length} 道题（总分 ${total} 分），请在右侧确认排版后导出 PDF！`);
}

// ---- PDF & XeLaTeX Export Engine ----
async function exportExamPDF(showAnswers) {
  const sections = groupPaperSections(store.state.paperItems, QUESTION_BY_ID);
  if (!sections.length) {
    showToast('当前组卷篮为空，请先选择或一键生成试题！');
    return;
  }

  const baseName = (store.state.paperConfig.title || '数学物理方程模拟试卷').replace(/[\\/:*?"<>|]/g, '_');
  const fileSuffix = showAnswers ? '_蓝字参考答案' : '_空白试卷';

  // Route 1: If optional local XeLaTeX server is running, compile real XeLaTeX PDF directly!
  if (localLatexAvailable) {
    showToast(`正在调用本地 XeLaTeX 后台编译${showAnswers ? '蓝字答案' : '空白试卷'} PDF...`, 4000);
    try {
      const tex = generateXeLaTeX(store.state.paperConfig, sections, showAnswers);
      const res = await fetch(`${LOCAL_LATEX_URL}/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tex, filename: `${baseName}${fileSuffix}.pdf` })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error('XeLaTeX error:', err);
        showToast('XeLaTeX 编译出错，自动切换为浏览器矢量 PDF 导出。');
      } else {
        const blob = await res.blob();
        downloadBlob(blob, `${baseName}${fileSuffix}.pdf`);
        showToast(`✅ XeLaTeX 编译成功！已下载 ${baseName}${fileSuffix}.pdf`);
        return;
      }
    } catch (e) {
      console.warn('Local XeLaTeX request failed, falling back to browser vector PDF:', e);
    }
  }

  // Route 2 (Static GitHub Pages Universal Mode): Exact A4 Vector Print-to-PDF!
  const printMount = document.getElementById('print-mount');
  renderPaginatedExam(printMount, store.state.paperConfig, sections, showAnswers);

  const prevTitle = document.title;
  document.title = `${baseName}${fileSuffix}`;
  showToast('正在打开高清 A4 矢量 PDF 导出窗口，请选择「另存为 PDF」（保持默认边距与背景图形）', 4000);

  // Give browser one frame to layout fonts & KaTeX before invoking print dialog
  setTimeout(() => {
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 800);
  }, 120);
}

function downloadTexSource(showAnswers) {
  const sections = groupPaperSections(store.state.paperItems, QUESTION_BY_ID);
  if (!sections.length) {
    showToast('当前组卷篮为空！');
    return;
  }
  const tex = generateXeLaTeX(store.state.paperConfig, sections, showAnswers);
  const baseName = (store.state.paperConfig.title || '数学物理方程模拟试卷').replace(/[\\/:*?"<>|]/g, '_');
  const suffix = showAnswers ? '_蓝字参考答案' : '_空白试卷';
  const blob = new Blob([tex], { type: 'application/x-tex;charset=utf-8' });
  downloadBlob(blob, `${baseName}${suffix}.tex`);
  showToast(`已下载 XeLaTeX 源码：${baseName}${suffix}.tex`);
}

function openInOverleaf(showAnswers) {
  const sections = groupPaperSections(store.state.paperItems, QUESTION_BY_ID);
  if (!sections.length) {
    showToast('当前组卷篮为空！');
    return;
  }
  const tex = generateXeLaTeX(store.state.paperConfig, sections, showAnswers);
  const baseName = (store.state.paperConfig.title || '数学物理方程模拟试卷').replace(/[\\/:*?"<>|]/g, '_');
  const suffix = showAnswers ? '_蓝字答案' : '_空白卷';
  document.getElementById('overleaf-snip').value = encodeURIComponent(tex);
  document.getElementById('overleaf-name').value = `${baseName}${suffix}.tex`;
  document.getElementById('overleaf-form').submit();
  showToast('正在跳转到 Overleaf，请在左上角 Menu 将编译器设为 XeLaTeX 后编译！', 4000);
}

// ---- Tab Switching ----
function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.view-panel').forEach(sec => {
    sec.classList.toggle('active', sec.id === `view-${tab}`);
  });

  if (tab === 'practice') {
    renderPracticeView();
  } else if (tab === 'knowledge') {
    renderKnowledgeSection();
  } else if (tab === 'wrong') {
    renderWrongView();
  } else if (tab === 'builder') {
    syncBuilderConfigInputs();
    renderSmartKPCheckboxes();
    renderBuilderBasketAndPreview();
  }
}

// ---- Global Event Delegation ----
function bindEvents() {
  // Navigation tabs
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Search & Sidebar Filters
  let searchDebounce = null;
  document.getElementById('filter-search').addEventListener('input', e => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      filterState.search = e.target.value;
      currentPage = 1;
      focusIndex = 0;
      renderPracticeView();
    }, 150);
  });

  document.getElementById('filter-type-chips').addEventListener('click', e => {
    const btn = e.target.closest('.filter-chip');
    if (!btn) return;
    filterState.type = btn.dataset.type;
    currentPage = 1;
    focusIndex = 0;
    renderFilterSidebar();
    renderPracticeView();
  });

  document.getElementById('filter-paper-select').addEventListener('change', e => {
    filterState.paper = e.target.value;
    currentPage = 1;
    focusIndex = 0;
    renderPracticeView();
  });

  document.getElementById('filter-status-select').addEventListener('change', e => {
    filterState.status = e.target.value;
    currentPage = 1;
    focusIndex = 0;
    renderPracticeView();
  });

  document.getElementById('toggle-dedupe').addEventListener('change', e => {
    filterState.dedupe = e.target.checked;
    currentPage = 1;
    focusIndex = 0;
    renderPracticeView();
  });

  document.getElementById('toggle-shuffle').addEventListener('change', e => {
    filterState.shuffle = e.target.checked;
    if (filterState.shuffle) shuffleSeed = Math.floor(Math.random() * 100000);
    currentPage = 1;
    focusIndex = 0;
    renderPracticeView();
  });

  document.getElementById('filter-kp-tree').addEventListener('click', e => {
    const kpBtn = e.target.closest('[data-kp]');
    const chBtn = e.target.closest('[data-chapter]');
    if (kpBtn) {
      const kp = kpBtn.dataset.kp;
      filterState.kp = filterState.kp === kp ? 'ALL' : kp;
      filterState.chapter = 'ALL';
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      renderPracticeView();
    } else if (chBtn) {
      const ch = chBtn.dataset.chapter;
      filterState.chapter = filterState.chapter === ch ? 'ALL' : ch;
      filterState.kp = 'ALL';
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      renderPracticeView();
    }
  });

  document.getElementById('btn-reset-filters').addEventListener('click', () => {
    filterState = {
      search: '', type: 'ALL', paper: 'ALL', status: 'ALL',
      chapter: 'ALL', kp: 'ALL', dedupe: false, shuffle: false
    };
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-status-select').value = 'ALL';
    document.getElementById('toggle-dedupe').checked = false;
    document.getElementById('toggle-shuffle').checked = false;
    currentPage = 1;
    focusIndex = 0;
    renderFilterSidebar();
    renderPracticeView();
  });

  // Practice mode switcher
  document.getElementById('practice-mode-switch').addEventListener('click', e => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn) return;
    practiceMode = btn.dataset.mode;
    document.querySelectorAll('#practice-mode-switch button').forEach(b =>
      b.classList.toggle('active', b === btn)
    );
    renderPracticeView();
  });

  // Expand / Collapse all answers on current page
  document.getElementById('btn-toggle-all-answers').addEventListener('click', () => {
    const filtered = getFilteredQuestions();
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = filtered.slice(start, start + PAGE_SIZE);
    if (allExpandedOnPage) {
      pageItems.forEach(q => revealedIds.delete(q.id));
    } else {
      pageItems.forEach(q => revealedIds.add(q.id));
    }
    renderPracticeView();
  });

  // Add all filtered questions to exam basket
  document.getElementById('btn-add-filtered-paper').addEventListener('click', () => {
    const filtered = getFilteredQuestions();
    if (!filtered.length) return;
    if (filtered.length > 30 && !confirm(`当前筛选共有 ${filtered.length} 道题，确定全部加入组卷篮吗？（通常一张试卷约 12–15 题）`)) {
      return;
    }
    let added = 0;
    filtered.forEach(q => {
      if (!store.isInPaper(q.id)) {
        store.toggleInPaper(q);
        added++;
      }
    });
    renderPracticeView();
    showToast(`已将 ${added} 道新试题加入组卷篮！`);
  });

  // Pagination clicks
  document.getElementById('practice-pagination').addEventListener('click', e => {
    const btn = e.target.closest('button[data-page]');
    if (!btn || btn.disabled) return;
    currentPage = Number(btn.dataset.page);
    renderPracticeView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Delegated card actions across Practice AND Wrong views
  const handleCardClick = e => {
    // Jump by clicking KP badge
    const kpTag = e.target.closest('[data-jump-kp]');
    if (kpTag) {
      filterState.kp = kpTag.dataset.jumpKp;
      filterState.chapter = 'ALL';
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      switchTab('practice');
      return;
    }

    // Focus navigation buttons
    if (e.target.id === 'focus-prev') {
      focusIndex = Math.max(0, focusIndex - 1);
      renderPracticeView();
      return;
    }
    if (e.target.id === 'focus-next') {
      focusIndex++;
      renderPracticeView();
      return;
    }

    const actBtn = e.target.closest('[data-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.act;
    const qid = actBtn.dataset.id;
    const q = QUESTION_BY_ID.get(qid);
    if (!q) return;

    if (act === 'reveal') {
      if (revealedIds.has(qid)) revealedIds.delete(qid);
      else revealedIds.add(qid);
    } else if (act === 'wrong') {
      const nowWrong = store.toggleWrong(qid);
      showToast(nowWrong ? '★ 已加入错题库' : '已移出错题库');
    } else if (act === 'mastered') {
      const nowM = store.toggleMastered(qid);
      showToast(nowM ? '✓ 已标记为掌握' : '已取消掌握标记');
    } else if (act === 'paper') {
      const added = store.toggleInPaper(q);
      showToast(added ? '+ 已加入组卷篮' : '已从组卷篮移除');
    }

    if (activeTab === 'practice') renderPracticeView();
    else if (activeTab === 'wrong') renderWrongView();
    else if (activeTab === 'knowledge') renderKnowledgeSection();
  };

  const handleNoteInput = e => {
    if (e.target.matches('textarea[data-note-id]')) {
      store.setNote(e.target.dataset.noteId, e.target.value);
    }
  };

  document.getElementById('practice-content').addEventListener('click', handleCardClick);
  document.getElementById('practice-content').addEventListener('input', handleNoteInput);
  document.getElementById('wrong-list-container').addEventListener('click', handleCardClick);
  document.getElementById('wrong-list-container').addEventListener('input', handleNoteInput);
  document.getElementById('campus-leaderboard-panel').addEventListener('click', e => {
    if (e.target.id === 'btn-switch-top-freq') {
      knowledgeSubTab = 'top-freq';
      renderKnowledgeSection();
      return;
    }
    handleCardClick(e);
  });
  document.getElementById('campus-leaderboard-panel').addEventListener('input', handleNoteInput);

  // Knowledge / Leaderboard sub-tab switcher
  document.getElementById('knowledge-subtab-switch').addEventListener('click', e => {
    const btn = e.target.closest('button[data-subtab]');
    if (!btn) return;
    knowledgeSubTab = btn.dataset.subtab;
    renderKnowledgeSection();
    if (knowledgeSubTab === 'top-wrong') loadCampusTopWrong(false);
  });

  document.getElementById('btn-refresh-top-wrong').addEventListener('click', () => {
    loadCampusTopWrong(true);
    showToast('已刷新全校匿名高频错题榜');
  });

  document.getElementById('btn-top-to-paper').addEventListener('click', () => {
    let qs = [];
    if (knowledgeSubTab === 'top-wrong') {
      qs = (campusTopWrong || []).map(r => QUESTION_BY_ID.get(r.question_id)).filter(Boolean);
    } else if (knowledgeSubTab === 'top-freq') {
      qs = getTopFrequentExamQuestions(20);
    }
    if (!qs.length) return;
    let added = 0;
    qs.slice(0, 15).forEach(q => {
      if (!store.isInPaper(q.id)) {
        store.toggleInPaper(q);
        added++;
      }
    });
    renderKnowledgeSection();
    showToast(`已将前 ${Math.min(qs.length, 15)} 道上榜重点题中的 ${added} 道新题加入组卷篮！`);
  });

  document.getElementById('btn-open-campus-top-wrong')?.addEventListener('click', () => {
    knowledgeSubTab = 'top-wrong';
    switchTab('knowledge');
    loadCampusTopWrong(true);
  });

  // Focus mode keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (activeTab !== 'practice' || practiceMode !== 'focus') return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const filtered = getFilteredQuestions();
    if (!filtered.length) return;
    const q = filtered[focusIndex];
    if (!q) return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (revealedIds.has(q.id)) revealedIds.delete(q.id);
      else revealedIds.add(q.id);
      renderPracticeView();
    } else if (e.key === 'ArrowRight') {
      if (focusIndex < filtered.length - 1) {
        focusIndex++;
        renderPracticeView();
      }
    } else if (e.key === 'ArrowLeft') {
      if (focusIndex > 0) {
        focusIndex--;
        renderPracticeView();
      }
    } else if (e.key.toLowerCase() === 'w') {
      const nowW = store.toggleWrong(q.id);
      showToast(nowW ? '★ 已加入错题库' : '已移出错题库');
      renderPracticeView();
    } else if (e.key.toLowerCase() === 's') {
      const nowM = store.toggleMastered(q.id);
      showToast(nowM ? '✓ 已标记掌握' : '已取消掌握标记');
      renderPracticeView();
    } else if (e.key.toLowerCase() === 'p') {
      const added = store.toggleInPaper(q);
      showToast(added ? '+ 已加入组卷篮' : '已从组卷篮移除');
      renderPracticeView();
    }
  });

  // Knowledge Map View clicks
  document.getElementById('kp-dashboard-grid').addEventListener('click', e => {
    const smartBtn = e.target.closest('[data-toggle-smart-kp]');
    if (smartBtn) {
      e.stopPropagation();
      const kp = smartBtn.dataset.toggleSmartKp;
      if (smartSelectedKPs.has(kp)) smartSelectedKPs.delete(kp);
      else smartSelectedKPs.add(kp);
      renderKnowledgeDashboard();
      showToast(smartSelectedKPs.has(kp) ? `已勾选「${kp}」为组卷重点` : `已取消「${kp}」`);
      return;
    }
    const row = e.target.closest('[data-open-kp]');
    if (row) {
      filterState.kp = row.dataset.openKp;
      filterState.chapter = 'ALL';
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      switchTab('practice');
    }
  });

  document.getElementById('btn-goto-builder-from-kp').addEventListener('click', () => switchTab('builder'));

  // Wrong View controls
  document.getElementById('wrong-chapter-filter').addEventListener('change', e => {
    wrongFilter.chapter = e.target.value;
    renderWrongView();
  });
  document.getElementById('wrong-type-filter').addEventListener('change', e => {
    wrongFilter.type = e.target.value;
    renderWrongView();
  });
  document.getElementById('btn-wrong-focus').addEventListener('click', () => {
    if (!store.getWrongIds().length) {
      showToast('错题库为空！');
      return;
    }
    filterState.status = 'WRONG';
    document.getElementById('filter-status-select').value = 'WRONG';
    practiceMode = 'focus';
    focusIndex = 0;
    document.querySelectorAll('#practice-mode-switch button').forEach(b =>
      b.classList.toggle('active', b.dataset.mode === 'focus')
    );
    switchTab('practice');
  });
  document.getElementById('btn-wrong-to-paper').addEventListener('click', () => {
    const ids = store.getWrongIds();
    if (!ids.length) {
      showToast('错题库为空！');
      return;
    }
    const items = ids.map(id => QUESTION_BY_ID.get(id)).filter(Boolean).map(q => ({
      id: q.id,
      score: Number(q.score) || 10,
      typeName: q.question_type || '解答题'
    }));
    store.setPaperItems(items);
    switchTab('builder');
    showToast(`已将全部 ${items.length} 道错题载入组卷篮！`);
  });

  // ---- Builder Header Config Inputs ----
  const cfgFieldIds = [
    ['cfg-title', 'title'],
    ['cfg-year', 'year'],
    ['cfg-semester', 'semester'],
    ['cfg-subject', 'subject'],
    ['cfg-college', 'college'],
    ['cfg-paperType', 'paperType'],
    ['cfg-author', 'author'],
    ['cfg-reviewer', 'reviewer'],
    ['cfg-stationery', 'stationery']
  ];
  let previewDebounce = null;
  cfgFieldIds.forEach(([domId, key]) => {
    document.getElementById(domId).addEventListener('input', e => {
      store.updatePaperConfig({ [key]: e.target.value });
      clearTimeout(previewDebounce);
      previewDebounce = setTimeout(() => renderBuilderBasketAndPreview(), 120);
    });
  });
  document.getElementById('cfg-answerBadge').addEventListener('change', e => {
    store.updatePaperConfig({ answerBadge: e.target.checked });
    renderBuilderBasketAndPreview();
  });

  document.getElementById('btn-next-seq').addEventListener('click', () => {
    const nextNum = (store.state.paperConfig.seqNum || store.state.paperCounter) + 1;
    const cn = toChineseNumber(nextNum);
    store.state.paperCounter = Math.max(store.state.paperCounter, nextNum);
    store.updatePaperConfig({
      seqNum: nextNum,
      title: `中国海洋大学全日制本科课程期末考试模拟试卷（${cn}）`,
      paperType: `模拟（${cn}）`
    });
    syncBuilderConfigInputs();
    renderBuilderBasketAndPreview();
    showToast(`已将试卷标题更新为「模拟试卷（${cn}）」`);
  });

  // Smart KP checkboxes
  document.getElementById('smart-kp-list').addEventListener('change', e => {
    if (e.target.matches('input[type="checkbox"]')) {
      if (e.target.checked) smartSelectedKPs.add(e.target.value);
      else smartSelectedKPs.delete(e.target.value);
    }
  });
  document.getElementById('btn-clear-smart-kps').addEventListener('click', () => {
    smartSelectedKPs.clear();
    renderSmartKPCheckboxes();
  });

  // Smart Generator Presets & Button
  document.getElementById('btn-preset-2023a').addEventListener('click', () => {
    document.getElementById('quota-简答题').value = 3;
    document.getElementById('quota-解答题').value = 5;
    document.getElementById('quota-计算题').value = 2;
    document.getElementById('quota-证明题').value = 2;
    document.getElementById('quota-综合题').value = 2;
    runSmartGenerate({ preferWrong: false, preferRecent: true });
  });

  document.getElementById('btn-preset-recent').addEventListener('click', () => {
    document.getElementById('smart-prefer-recent').checked = true;
    runSmartGenerate({ preferWrong: false, preferRecent: true });
  });

  document.getElementById('btn-preset-wrong').addEventListener('click', () => {
    const ids = store.getWrongIds();
    if (!ids.length) {
      showToast('错题库目前为空，请先在刷题时收藏难题！');
      return;
    }
    const items = ids.map(id => QUESTION_BY_ID.get(id)).filter(Boolean).map(q => ({
      id: q.id,
      score: Number(q.score) || 10,
      typeName: q.question_type || '解答题'
    }));
    store.setPaperItems(items);
    renderBuilderBasketAndPreview();
    showToast(`已载入全部 ${items.length} 道错题！`);
  });

  document.getElementById('btn-smart-generate').addEventListener('click', () => {
    runSmartGenerate({
      preferWrong: document.getElementById('smart-prefer-wrong').checked,
      preferRecent: document.getElementById('smart-prefer-recent').checked
    });
  });

  // Basket item editing (score, up/down, swap, delete)
  document.getElementById('builder-basket-list').addEventListener('change', e => {
    if (e.target.matches('[data-basket-score]')) {
      store.updatePaperItemScore(e.target.dataset.basketScore, e.target.value);
      renderBuilderBasketAndPreview();
    }
  });
  document.getElementById('builder-basket-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-basket-act]');
    if (!btn) return;
    const act = btn.dataset.basketAct;
    const id = btn.dataset.id;
    if (act === 'del') {
      store.removeFromPaper(id);
      renderBuilderBasketAndPreview();
    } else if (act === 'up') {
      store.movePaperItem(id, -1);
      renderBuilderBasketAndPreview();
    } else if (act === 'down') {
      store.movePaperItem(id, 1);
      renderBuilderBasketAndPreview();
    } else if (act === 'swap') {
      const curQ = QUESTION_BY_ID.get(id);
      if (!curQ) return;
      const inBasketNorms = new Set(
        store.state.paperItems.map(it => QUESTION_BY_ID.get(it.id)?._normKey).filter(Boolean)
      );
      const candidates = ALL_QUESTIONS.filter(q =>
        q.question_type === curQ.question_type && !inBasketNorms.has(q._normKey)
      );
      // Prefer same knowledge point first
      const sameKp = candidates.filter(q =>
        (q.knowledge_points || []).some(k => (curQ.knowledge_points || []).includes(k))
      );
      const pickPool = sameKp.length ? sameKp : candidates;
      if (!pickPool.length) {
        showToast('该题型已无其他可替换题目');
        return;
      }
      const nextQ = pickPool[Math.floor(Math.random() * pickPool.length)];
      store.replacePaperItem(id, nextQ);
      renderBuilderBasketAndPreview();
      showToast(`已替换为 ${nextQ.paper_id} 同题型试题`);
    }
  });

  document.getElementById('btn-goto-pick-more').addEventListener('click', () => switchTab('practice'));
  document.getElementById('btn-clear-basket').addEventListener('click', () => {
    if (!store.state.paperItems.length) return;
    if (confirm('确定清空当前组卷篮中的全部题目吗？')) {
      store.clearPaper();
      renderBuilderBasketAndPreview();
    }
  });

  // Saved papers history actions
  document.getElementById('saved-papers-list').addEventListener('click', e => {
    const loadBtn = e.target.closest('[data-saved-load]');
    const delBtn = e.target.closest('[data-saved-del]');
    if (loadBtn) {
      store.loadSavedPaper(loadBtn.dataset.savedLoad);
      syncBuilderConfigInputs();
      renderBuilderBasketAndPreview();
      showToast('已载入历史模拟试卷！');
    } else if (delBtn) {
      store.deleteSavedPaper(delBtn.dataset.savedDel);
      renderBuilderBasketAndPreview();
    }
  });

  // Preview mode & zoom
  document.getElementById('preview-mode-switch').addEventListener('click', e => {
    const btn = e.target.closest('button[data-preview]');
    if (!btn) return;
    previewMode = btn.dataset.preview;
    document.querySelectorAll('#preview-mode-switch button').forEach(b =>
      b.classList.toggle('active', b === btn)
    );
    renderBuilderBasketAndPreview();
  });

  const zoomSel = document.getElementById('preview-zoom');
  zoomSel.value = String(previewZoom);
  zoomSel.addEventListener('change', e => {
    previewZoom = e.target.value === 'auto' ? 'auto' : (Number(e.target.value) || 0.85);
    applyPreviewScale();
  });

  window.addEventListener('resize', () => {
    if (activeTab === 'builder') applyPreviewScale();
  });

  // Mobile Filter Drawer Controls
  const openMobileFilter = () => {
    document.getElementById('filter-sidebar')?.classList.add('mobile-open');
    document.getElementById('mobile-filter-backdrop')?.classList.add('open');
  };
  const closeMobileFilter = () => {
    document.getElementById('filter-sidebar')?.classList.remove('mobile-open');
    document.getElementById('mobile-filter-backdrop')?.classList.remove('open');
  };
  document.getElementById('btn-open-mobile-filter')?.addEventListener('click', openMobileFilter);
  document.getElementById('btn-close-mobile-filter')?.addEventListener('click', closeMobileFilter);
  document.getElementById('btn-apply-mobile-filter')?.addEventListener('click', closeMobileFilter);
  document.getElementById('mobile-filter-backdrop')?.addEventListener('click', closeMobileFilter);

  // Export & Save Buttons
  document.getElementById('btn-export-exam-pdf').addEventListener('click', () => exportExamPDF(false));
  document.getElementById('btn-export-answer-pdf').addEventListener('click', () => exportExamPDF(true));
  document.getElementById('btn-save-advance').addEventListener('click', () => {
    const rec = store.saveCurrentPaperAndAdvance();
    if (!rec) {
      showToast('请先添加至少一道试题再保存！');
      return;
    }
    const nextCn = toChineseNumber(store.state.paperCounter);
    store.updatePaperConfig({
      seqNum: store.state.paperCounter,
      title: `中国海洋大学全日制本科课程期末考试模拟试卷（${nextCn}）`,
      paperType: `模拟（${nextCn}）`
    });
    syncBuilderConfigInputs();
    renderBuilderBasketAndPreview();
    showToast(`✅ 已保存「${rec.config.title}」，下一套已自动命名为模拟试卷（${nextCn}）！`);
  });

  // LaTeX / Overleaf Modal
  document.getElementById('btn-latex-modal').addEventListener('click', () => {
    document.getElementById('modal-latex').classList.add('open');
  });
  document.getElementById('btn-dl-tex-blank').addEventListener('click', () => downloadTexSource(false));
  document.getElementById('btn-dl-tex-answer').addEventListener('click', () => downloadTexSource(true));
  document.getElementById('btn-overleaf-blank').addEventListener('click', () => openInOverleaf(false));
  document.getElementById('btn-overleaf-answer').addEventListener('click', () => openInOverleaf(true));

  // Backup / Restore Modal
  document.getElementById('btn-backup-modal').addEventListener('click', () => {
    document.getElementById('modal-backup').classList.add('open');
  });
  document.getElementById('btn-export-backup').addEventListener('click', () => {
    const json = store.exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const dt = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, `数理方程题库进度备份_${dt}.json`);
    showToast('已导出学习进度与错题库备份！');
  });
  document.getElementById('input-import-backup').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      store.importBackupJSON(text);
      updateGlobalStats();
      syncBuilderConfigInputs();
      switchTab(activeTab);
      document.getElementById('modal-backup').classList.remove('open');
      showToast('✅ 备份导入成功！');
    } catch (err) {
      showToast('❌ 导入失败：JSON 格式无效');
    } finally {
      e.target.value = '';
    }
  });

  // Close modals
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).classList.remove('open');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach(bg => {
    bg.addEventListener('click', e => {
      if (e.target === bg) bg.classList.remove('open');
    });
  });

  // Subscribe to store updates for stats
  store.subscribe(() => {
    updateGlobalStats();
  });

  // Sign out button
  document.getElementById('btn-sign-out').addEventListener('click', async () => {
    const sb = getSupabase();
    await sb.auth.signOut();
    handleSignedOut('您已安全退出登录。');
  });

  // Live cloud sync indicator in topbar
  store.onSyncStatus((status, detail) => {
    const pill = document.getElementById('cloud-sync-pill');
    if (!pill) return;
    pill.classList.remove('syncing', 'error');
    if (status === 'syncing') {
      pill.classList.add('syncing');
      pill.textContent = '☁️ 同步中...';
      pill.title = '正在将学习进度保存至云端...';
    } else if (status === 'error') {
      pill.classList.add('error');
      pill.textContent = '⚠️ 本地暂存';
      pill.title = `云端同步暂时异常（${detail}），数据已保留在本地，稍后将自动重试`;
    } else {
      pill.textContent = '☁️ 云端已同步';
      pill.title = bankFromCache
        ? '个人进度已云端同步 · 题库命中本地版本缓存（秒开省流量）'
        : '错题库、笔记与历史模拟试卷已同步至你的海大邮箱账号';
      // Invalidate cached campus leaderboard so fresh wrong edits show up next time
      campusTopWrong = null;
    }
  });
}

function handleSignedOut(notice = '') {
  activeUserId = null;
  bankLoaded = false;
  ALL_PAPERS = [];
  ALL_QUESTIONS = [];
  QUESTION_BY_ID = new Map();
  revealedIds.clear();
  store.unbindUser();
  showAuthPortal(notice);
}

async function handleSignedIn(session) {
  const user = session?.user;
  if (!user || !isValidOucEmail(user.email)) {
    const sb = getSupabase();
    await sb.auth.signOut();
    handleSignedOut('仅支持中国海洋大学学生邮箱（@stu.ouc.edu.cn）登录使用。');
    return;
  }

  // Avoid duplicate bootstrap if same user already active and loaded
  if (activeUserId === user.id && bankLoaded) {
    showMainAppShell(user.email);
    return;
  }

  activeUserId = user.id;
  showMainAppShell(user.email);

  const contentEl = document.getElementById('practice-content');
  contentEl.innerHTML = `
    <div class="empty-state">
      <div class="spinner"></div>
      <h3>正在从云端加载全部历年真题与您的个人学习记录...</h3>
      <p>已验证海大校园账号：${escapeHtml(user.email)}</p>
    </div>
  `;

  try {
    await Promise.all([
      waitForKatex(2500),
      store.bindUser(user.id),
      loadQuestionBank()
    ]);
    bankLoaded = true;
    checkLocalLatexServer();
    if (!eventsBound) {
      bindEvents();
      eventsBound = true;
    }
    updateGlobalStats();
    renderFilterSidebar();
    syncBuilderConfigInputs();
    renderSmartKPCheckboxes();
    renderPracticeView();
  } catch (err) {
    console.error('Failed to load protected question bank:', err);
    contentEl.innerHTML = `
      <div class="empty-state">
        <h3>云端题库加载失败</h3>
        <p>${escapeHtml(err.message)}</p>
        <button class="btn btn-primary" onclick="window.location.reload()">重试加载</button>
      </div>
    `;
  }
}

// ---- Bootstrap ----
async function init() {
  initThemeToggle();
  showAuthChecking();
  initAuthUI({
    onSignedIn: session => handleSignedIn(session)
  });

  try {
    const sb = getSupabase();

    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        handleSignedIn(session).then(() => openPasswordResetModal());
      } else if (event === 'SIGNED_IN' && session) {
        handleSignedIn(session);
      } else if (event === 'SIGNED_OUT') {
        handleSignedOut();
      }
    });

    const { data, error } = await sb.auth.getSession();
    if (error || !data?.session) {
      showAuthPortal();
      return;
    }
    await handleSignedIn(data.session);
  } catch (err) {
    console.error('Supabase initialization error:', err);
    showAuthPortal(`连接认证服务失败：${err.message || err}`);
  }
}

init();
