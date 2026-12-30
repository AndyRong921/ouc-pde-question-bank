/**
 * Main Application Controller for:
 * 海德学院数学专业课程历年真题库与智能组卷系统（中国海洋大学）
 *
 * Features:
 * - Multi-course architecture with top-left course switcher dropdown
 *   - Default course: 数学物理方程 (open, IndexedDB versioned cache)
 *   - Password-gated courses: e.g. 测试 (Bayesian, verified server-side via Edge Function, session-RAM only)
 * - Bilingual EN / 中文 / 双语 switching for foreign-partner courses (both stems & solutions)
 * - Inline figures & attached appendices during practice; auto-collected end-of-paper appendices during exam building
 * - Dark Mode (preserving pure white A4 paper & blue answers), Cloud Sync, Campus Anonymous Top 20
 */

import { generateXeLaTeX, stripChineseParenthetical, toChineseNumber } from './latexGenerator.js?v=20261230a';
import { escapeHtml, renderMathHTML } from './mathRenderer.js?v=20261230a';
import { makeDefaultHeader, store } from './store.js?v=20261230a';
import { groupPaperSections, renderPaginatedExam, TYPE_ORDER } from './examPreview.js?v=20261230a';
import { generateDirectExamPdfBlob, generatePersonalNotesPdfBlob } from './pdfExporter.js?v=20261230a';
import { drawMindMapConnectors, renderKnowledgeMindMap } from './knowledgeMindMap.js?v=20261230a';
import { getCourseNotedQuestions, renderPersonalNotesView } from './personalNotes.js?v=20261230a';
import { getMasteryRank, MASTERY_RANKS } from './masteryRanks.js?v=20261230a';
import {
  getUnreadReleaseStatus,
  markCourseReleasesSeen,
  renderScopedChangelogModalHTML
} from './changelog.js?v=20261230a';
import { PDE_NOTES_META, PDE_NOTES_PDF_CHAPTERS, PDE_NOTES_SECTIONS } from './pdeNotesSummary.js?v=20261230a';
import {
  clearUnlockedCourseMemory,
  deleteSharedPaper,
  fetchCourseCatalog,
  fetchMyUnlockedCourseIds,
  fetchMyUserProfile,
  fetchProtectedQuestionBank,
  fetchSharedPapers,
  fetchStudyLeaderboard,
  fetchTopWrongQuestions,
  getSupabase,
  getUnlockedCourseFromMemory,
  incrementSharedPaperDownload,
  isValidOucEmail,
  publishSharedPaper,
  recordStudyTime,
  toggleSharedPaperLike,
  unlockPasswordCourse,
  updateMyNickname
} from './supabaseClient.js?v=20261230a';
import {
  initAuthUI,
  openPasswordResetModal,
  showAuthChecking,
  showAuthPortal,
  showMainAppShell
} from './authUI.js?v=20261230a';

const LOCAL_LATEX_URL = 'http://127.0.0.1:8765';
const PAGE_SIZE = 15;

// ---- Global App Runtime State ----
let COURSE_CATALOG = [];
let ACTIVE_COURSE = {
  course_id: 'pde',
  name: '数学物理方程',
  subtitle: '海德学院 · 2007–2024 全套真题 · 智能组卷与 LaTeX 排版',
  is_default: true,
  requires_password: false,
  bilingual: false,
  exam_language: 'zh',
  type_order: TYPE_ORDER,
  default_type_quotas: { '简答题': 3, '解答题': 5, '计算题': 2, '证明题': 2, '综合题': 2 }
};
let PENDING_UNLOCK_COURSE = null;
let PERMANENTLY_UNLOCKED_COURSES = new Set();

let ALL_PAPERS = [];
let ALL_QUESTIONS = [];
let QUESTION_BY_ID = new Map();
let CHAPTER_KP_TREE = []; // [{ chapter, count, kps: [{ name, count }] }]
let ALL_TYPES = [];

let activeTab = 'practice';
let knowledgeSubTab = 'map'; // 'map' | 'study-rank' | 'top-wrong' | 'top-freq'
let kpMapViewMode = 'mindmap'; // 'mindmap' | 'list'
let mindMapState = { mode: 'overview', chapter: null, kp: null, showAllQuestions: false };
let campusTopWrong = null;
let campusTopWrongLoading = false;
let studyLeaderboard = null;
let studyLeaderboardLoading = false;
let studyLeaderboardSort = 'progress'; // 'progress' | 'duration'
let currentUserProfile = { nickname: '小七仔', seq_no: null, is_admin: false, course_study_seconds: {}, email: '' };
let studyTimerInterval = null;
let studyTimerBound = false;
let pendingStudySeconds = 0;
let studyFlushInFlight = false;
let studyFirstFlushDone = false;
let builderSubTab = 'compose'; // 'compose' | 'shared'
let shareOnDownloadEnabled = (() => {
  try {
    const v = localStorage.getItem('ouc_pde_share_prompt');
    return v === null ? true : v === '1';
  } catch {
    return true;
  }
})();
let sharedPapers = null;
let sharedPapersLoading = false;
let sharedPapersSort = 'newest'; // 'newest' | 'popular' | 'downloads'
let sharedPapersSearch = '';
let lastSharedCompositionMap = new Map(); // compositionKey -> sharedPaperId
let loadedSharedPaperId = null;
let loadedSharedPaperKey = null;
let pendingShareContext = null; // { mode: 'download' | 'direct', showAnswers: boolean }
let bankFromCache = false;
let practiceMode = 'list'; // 'list' | 'focus'
let bilingualMode = 'both'; // 'both' | 'en' | 'zh' (for bilingual courses)
let cardLangOverrides = new Map(); // qid -> 'both' | 'en' | 'zh'
let focusIndex = 0;
let currentPage = 1;
let revealedIds = new Set();
let openNoteIds = new Set();
let expandedPaperFolders = new Set();
let allExpandedOnPage = false;

let filterState = {
  search: '',
  type: 'ALL',
  mode: 'ALL',
  paper: 'ALL',
  status: 'ALL',
  chapter: 'ALL',
  kps: [],
  dedupe: false,
  shuffle: false
};
let shuffleSeed = 1;

let wrongFilter = { chapter: 'ALL', type: 'ALL' };
let smartSelectedKPs = new Set();
let previewMode = 'blank'; // 'blank' | 'answer'
let previewZoom = window.innerWidth <= 860 ? 'auto' : 0.85;
let localLatexAvailable = false;
let isExportingPdf = false;
let isExportingPersonalPdf = false;
let eventsBound = false;
let activeUserId = null;
let bankLoaded = false;
let floatingBasketOpen = false;
let floatingBasketBottomPx = null;
let summarySubTab = 'summary'; // 'summary' | 'notes' | 'personal'
let activeNotesChapterId = 'ch1';
let summaryFilterGroup = 'all'; // 'all' | 'compare' | 'chapter'
let summarySearchQuery = '';
let summaryAllCollapsed = false;
let personalNotesState = {
  layout: 'question_then_note', // 'question_then_note' | 'notes_only'
  includeAnswer: false,
  search: '',
  chapter: 'ALL',
  deselectedIds: new Set(),
  customTitleByCourse: {}
};

function getEffectiveCourseTypeOrder() {
  return Array.isArray(ACTIVE_COURSE?.type_order) && ACTIVE_COURSE.type_order.length
    ? ACTIVE_COURSE.type_order
    : TYPE_ORDER;
}

function getEffectiveExamConfig() {
  return {
    ...store.getPaperConfig(),
    examLanguage: ACTIVE_COURSE?.exam_language || 'zh',
    courseId: ACTIVE_COURSE?.course_id || 'pde'
  };
}

function computeEffectiveZoom() {
  if (previewZoom !== 'auto') return Number(previewZoom) || 0.85;
  const wrap = document.querySelector('.preview-canvas-wrap');
  const availW = (wrap ? wrap.clientWidth : window.innerWidth) - 24;
  return Math.max(0.36, Math.min(1, availW / 794));
}

function applyPreviewScale() {
  const inner = document.getElementById('a4-preview-container');
  const wrap = document.querySelector('.preview-canvas-wrap');
  if (!inner) return;
  const scale = computeEffectiveZoom();
  inner.style.transform = `scale(${scale})`;
  inner.style.transformOrigin = 'top left';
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

// ---- Multi-Theme Manager (浅色 / 浅绿护眼 / 深色) ----
const THEME_STORAGE_KEY = 'ouc_pde_theme';
const THEME_ORDER = ['light', 'green', 'dark'];
const THEME_META = {
  light: {
    shortLabel: '浅色',
    fabLabel: '配色：浅色',
    metaColor: '#0c2340',
    toast: '已切换为浅色纸张模式'
  },
  green: {
    shortLabel: '护眼绿',
    fabLabel: '配色：护眼绿',
    metaColor: '#133a2c',
    toast: '已开启浅绿护眼模式（导出 PDF 仍保持白纸黑字）'
  },
  dark: {
    shortLabel: '深色',
    fabLabel: '配色：深色',
    metaColor: '#0b1120',
    toast: '已开启深色护眼模式（导出 PDF 仍保持白纸黑字）'
  }
};

function getCurrentTheme() {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || t === 'green' ? t : 'light';
}

function applyTheme(theme) {
  const normalized = THEME_ORDER.includes(theme) ? theme : 'light';
  if (normalized === 'light') {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = normalized;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // ignore
  }
  const meta = THEME_META[normalized];
  const metaColor = document.getElementById('meta-theme-color');
  if (metaColor) metaColor.setAttribute('content', meta.metaColor);

  document.querySelectorAll('[data-toggle-theme]').forEach(btn => {
    btn.textContent = btn.classList.contains('auth-theme-fab') ? meta.fabLabel : meta.shortLabel;
    btn.title = `当前：${meta.shortLabel}（点击切换 浅色 / 护眼绿 / 深色）`;
  });

  // Redraw SVG mind-map connectors immediately with matching theme palette
  const mmStage = document.getElementById('mm-stage');
  if (mmStage) {
    requestAnimationFrame(() => drawMindMapConnectors(mmStage));
  }
}

function initThemeToggle() {
  applyTheme(getCurrentTheme());
  document.querySelectorAll('[data-toggle-theme]').forEach(btn => {
    btn.addEventListener('click', () => {
      const curr = getCurrentTheme();
      const next = THEME_ORDER[(THEME_ORDER.indexOf(curr) + 1) % THEME_ORDER.length];
      applyTheme(next);
      showToast(THEME_META[next].toast);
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
    .replace(/```[\s\S]*?```/g, ' [Code] ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' [公式] ')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\varphi|\\phi/g, 'φ')
    .replace(/\\psi/g, 'ψ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\sigma/g, 'σ')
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

// ---- Course Notes Bundle & Scoped Changelog Helpers ----
function getActiveCourseNotesBundle() {
  const cid = ACTIVE_COURSE?.course_id || 'pde';
  if (cid === PDE_NOTES_META.courseId) {
    return {
      meta: PDE_NOTES_META,
      sections: PDE_NOTES_SECTIONS,
      pdfChapters: PDE_NOTES_PDF_CHAPTERS
    };
  }
  const mem = getUnlockedCourseFromMemory(cid);
  if (mem?.notesBundle && (mem.notesBundle.sections?.length || mem.notesBundle.pdfChapters?.length)) {
    return mem.notesBundle;
  }
  return null;
}

function getActiveCourseRemoteChangelog() {
  const cid = ACTIVE_COURSE?.course_id || 'pde';
  const mem = getUnlockedCourseFromMemory(cid);
  return mem?.courseChangelog || null;
}

function openScopedChangelogModal({ force = false } = {}) {
  const cid = ACTIVE_COURSE?.course_id || 'pde';
  const cName = ACTIVE_COURSE?.name || '当前课程';
  const remoteChangelog = getActiveCourseRemoteChangelog();
  const status = getUnreadReleaseStatus(store, cid, remoteChangelog);
  if (!force && !status.hasUnread) return;

  const modal = document.getElementById('modal-changelog');
  const titleEl = document.getElementById('changelog-modal-title');
  const bodyEl = document.getElementById('changelog-modal-body');
  if (!modal || !bodyEl) return;

  if (titleEl) {
    if (!force && status.unreadCourse && !status.unreadGlobal) {
      titleEl.textContent = `${cName} · 题库更新公告`;
    } else if (!force && status.unreadGlobal && !status.unreadCourse) {
      titleEl.textContent = '平台共同更新公告';
    } else {
      titleEl.textContent = `${cName} · 更新公告`;
    }
  }
  bodyEl.innerHTML = renderScopedChangelogModalHTML({
    courseId: cid,
    courseName: cName,
    remoteCourseChangelog: remoteChangelog,
    status,
    onlyUnread: !force
  });
  modal.classList.add('open');
}

// ---- Course Switcher & Indexing ----
function renderCourseSwitcher() {
  const sel = document.getElementById('course-switcher');
  const subtitleEl = document.getElementById('brand-course-subtitle');
  const tagEl = document.getElementById('brand-course-tag');
  if (!sel) return;

  sel.innerHTML = COURSE_CATALOG.map(c => {
    const isUnlocked =
      !c.requires_password ||
      PERMANENTLY_UNLOCKED_COURSES.has(c.course_id) ||
      Boolean(getUnlockedCourseFromMemory(c.course_id));
    const suffix = c.requires_password ? (isUnlocked ? '（已解锁）' : '（需密码）') : '';
    return `<option value="${escapeHtml(c.course_id)}">${escapeHtml(c.name)}${suffix}</option>`;
  }).join('');

  sel.value = ACTIVE_COURSE.course_id;
  if (subtitleEl) subtitleEl.textContent = ACTIVE_COURSE.subtitle || '海德学院数学专业课程真题库';
  if (tagEl) tagEl.textContent = ACTIVE_COURSE.bilingual ? '中英双语' : '海德数学';

  // Show global bilingual toggle only for bilingual courses
  const biWrap = document.getElementById('bilingual-mode-switch');
  if (biWrap) {
    biWrap.classList.toggle('hidden', !ACTIVE_COURSE.bilingual);
  }
}

function getPaperCategory(obj) {
  const v = `${obj?.variant || ''} ${obj?.paper_id || ''}`;
  if (/tutorial/i.test(v)) return 'tutorial';
  if (/assignment/i.test(v)) return 'assignment';
  if (/\btest\b/i.test(v)) return 'test';
  return 'exam';
}

function getPaperSortRank(obj) {
  const cat = getPaperCategory(obj);
  if (cat === 'exam') return 0;
  if (cat === 'test') return 1;
  if (cat === 'assignment') return 2;
  return 3;
}

function indexLoadedPapers(papers, { fromCache = false, preloadedTopWrong = null } = {}) {
  bankFromCache = Boolean(fromCache);
  campusTopWrong = preloadedTopWrong;

  ALL_PAPERS = (papers || []).slice().sort((a, b) => {
    const rankA = getPaperSortRank(a);
    const rankB = getPaperSortRank(b);
    if (rankA !== rankB) return rankA - rankB;
    if (rankA === 2) {
      return String(a.paper_id || '').localeCompare(String(b.paper_id || ''), undefined, { numeric: true });
    }
    if (b.year !== a.year) return b.year - a.year;
    return String(a.variant || '').localeCompare(String(b.variant || ''), undefined, { numeric: true });
  });

  QUESTION_BY_ID = new Map();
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

  const pdeChapterOrder = [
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
      const ia = pdeChapterOrder.indexOf(a);
      const ib = pdeChapterOrder.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a.localeCompare(b, 'en', { numeric: true });
    })
    .map(ch => {
      const entry = chMap.get(ch);
      const kps = Array.from(entry.kps.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));
      return { chapter: ch, count: entry.count, kps };
    });

  const order = getEffectiveCourseTypeOrder();
  const typeCounts = new Map();
  ALL_QUESTIONS.forEach(q => {
    const t = q.question_type || '解答题';
    typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
  });
  ALL_TYPES = Array.from(typeCounts.entries())
    .sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(([name, count]) => ({ name, count }));
}

async function activateCourse(courseMeta, { preloadedRecord = null, forceRefresh = false } = {}) {
  // Flush accumulated study time strictly to the PREVIOUS course before switching!
  const prevCourseId = ACTIVE_COURSE?.course_id;
  if (activeUserId && prevCourseId && prevCourseId !== courseMeta?.course_id && pendingStudySeconds >= 3) {
    await flushStudyTime({ keepalive: false, minSeconds: 3, courseIdOverride: prevCourseId });
  }
  pendingStudySeconds = 0;
  studyFirstFlushDone = false;

  ACTIVE_COURSE = courseMeta;
  store.setActiveCourse(courseMeta);

  // Reset per-view filters & expanded state cleanly when changing course
  filterState = {
    search: '', type: 'ALL', mode: 'ALL', paper: 'ALL', status: 'ALL',
    chapter: 'ALL', kps: [], dedupe: false, shuffle: false
  };
  wrongFilter = { chapter: 'ALL', type: 'ALL' };
  smartSelectedKPs.clear();
  studyLeaderboard = null;
  sharedPapers = null;
  sharedPapersSearch = '';
  loadedSharedPaperId = null;
  loadedSharedPaperKey = null;
  const spSearchEl = document.getElementById('shared-search-input');
  if (spSearchEl) spSearchEl.value = '';
  mindMapState = { mode: 'overview', chapter: null, kp: null, showAllQuestions: false };
  personalNotesState.search = '';
  personalNotesState.chapter = 'ALL';
  personalNotesState.deselectedIds.clear();
  revealedIds.clear();
  openNoteIds.clear();
  expandedPaperFolders.clear();
  const activeNotesBundle = getActiveCourseNotesBundle();
  if (!activeNotesBundle && summarySubTab !== 'personal') {
    summarySubTab = 'personal';
  }
  activeNotesChapterId = activeNotesBundle?.pdfChapters?.[0]?.id || 'ch1';
  summarySearchQuery = '';
  summaryFilterGroup = 'all';
  const sumSearchInp = document.getElementById('summary-search-input');
  if (sumSearchInp) sumSearchInp.value = '';
  document.querySelectorAll('#summary-filter-pills .summary-pill').forEach(p => {
    p.classList.toggle('active', p.dataset.summaryGroup === 'all');
  });
  const notesFrame = document.getElementById('notes-pdf-iframe');
  if (notesFrame) {
    notesFrame.dataset.loadedSrc = '';
    notesFrame.src = 'about:blank';
  }
  cardLangOverrides.clear();
  currentPage = 1;
  focusIndex = 0;

  const searchInput = document.getElementById('filter-search');
  if (searchInput) searchInput.value = '';
  const statusSel = document.getElementById('filter-status-select');
  if (statusSel) statusSel.value = 'ALL';
  const dedupeEl = document.getElementById('toggle-dedupe');
  if (dedupeEl) dedupeEl.checked = false;
  const shuffleEl = document.getElementById('toggle-shuffle');
  if (shuffleEl) shuffleEl.checked = false;

  if (preloadedRecord) {
    indexLoadedPapers(preloadedRecord.papers, {
      fromCache: false,
      preloadedTopWrong: preloadedRecord.topWrong || []
    });
  } else if (courseMeta.requires_password) {
    const mem = getUnlockedCourseFromMemory(courseMeta.course_id);
    if (!mem) throw new Error('该课程需要输入访问密码解锁');
    indexLoadedPapers(mem.papers, {
      fromCache: false,
      preloadedTopWrong: mem.topWrong || []
    });
  } else {
    const data = await fetchProtectedQuestionBank({ courseId: courseMeta.course_id, forceRefresh });
    indexLoadedPapers(data.papers, { fromCache: data.fromCache, preloadedTopWrong: null });
  }

  renderCourseSwitcher();
  updateGlobalStats();
  renderFilterSidebar();
  renderBuilderCourseControls();
  syncBuilderConfigInputs();
  renderSmartKPCheckboxes();

  // Refresh sync pill tooltip to reflect IndexedDB cache vs cloud-authorized protected course
  const pill = document.getElementById('cloud-sync-pill');
  if (pill && !pill.classList.contains('syncing') && !pill.classList.contains('error')) {
    pill.title = courseMeta.requires_password
      ? '个人进度已云端同步 · 授权状态已绑定海大账号（后续登录免密直达）'
      : (bankFromCache
        ? '个人进度已云端同步 · 题库命中本地版本缓存（秒开省流量）'
        : '错题库、笔记与历史模拟试卷已同步至你的海大邮箱账号');
  }

  switchTab(activeTab);

  // Per-course scoped update announcement: shows ONLY unread updates for THIS course + unread shared global updates!
  openScopedChangelogModal({ force: false });
}

function openCourseUnlockModal(courseMeta) {
  PENDING_UNLOCK_COURSE = courseMeta;
  document.getElementById('unlock-course-name').textContent = courseMeta.name;
  document.getElementById('input-course-password').value = '';
  const errEl = document.getElementById('course-unlock-error');
  errEl.textContent = '';
  errEl.classList.add('hidden');
  document.getElementById('modal-course-unlock').classList.add('open');
  setTimeout(() => document.getElementById('input-course-password').focus(), 80);
}

function cancelCourseUnlockModal() {
  PENDING_UNLOCK_COURSE = null;
  document.getElementById('modal-course-unlock').classList.remove('open');
  const sel = document.getElementById('course-switcher');
  if (sel) sel.value = ACTIVE_COURSE.course_id;
}

// ---- Filtering Pipeline ----
function getFilteredQuestions() {
  const kw = filterState.search.trim().toLowerCase();
  let list = ALL_QUESTIONS.filter(q => {
    if (filterState.type !== 'ALL' && q.question_type !== filterState.type) return false;
    if (filterState.mode !== 'ALL' && q.question_mode !== filterState.mode) return false;
    if (filterState.paper === 'RECENT_5') {
      if (q.year < 2020) return false;
    } else if (filterState.paper.startsWith('YEAR:')) {
      const targetYear = Number(filterState.paper.slice(5));
      if (q.year !== targetYear) return false;
    } else if (filterState.paper === 'ONLY_EXAMS') {
      if (getPaperCategory(q) !== 'exam') return false;
    } else if (filterState.paper === 'ONLY_TESTS') {
      if (getPaperCategory(q) !== 'test') return false;
    } else if (filterState.paper === 'ONLY_ASSIGNMENTS') {
      if (getPaperCategory(q) !== 'assignment') return false;
    } else if (filterState.paper === 'ONLY_TUTORIALS') {
      if (getPaperCategory(q) !== 'tutorial') return false;
    } else if (filterState.paper !== 'ALL' && q.paper_id !== filterState.paper) {
      return false;
    }
    if (filterState.chapter !== 'ALL' && q.chapter !== filterState.chapter) return false;
    if (filterState.kps.length) {
      const qKps = q.knowledge_points || [];
      if (!filterState.kps.every(k => qKps.includes(k))) return false;
    }

    if (filterState.status === 'UNMARKED' && (store.isMastered(q.id) || store.isWrong(q.id))) return false;
    if (filterState.status === 'MASTERED' && !store.isMastered(q.id)) return false;
    if (filterState.status === 'WRONG' && !store.isWrong(q.id)) return false;
    if (filterState.status === 'AI_COMPLETED' && q.answer_source !== 'ai_completed') return false;
    if (filterState.status === 'OFFICIAL_FIXED' && q.answer_source !== 'official_fixed') return false;

    if (kw) {
      const hay = `${q.paper_title} ${q.paper_id} ${q.question_type} ${q.chapter} ${(q.knowledge_points || []).join(' ')} ${q.stem} ${q.stem_zh || ''} ${q.answer} ${q.answer_zh || ''}`.toLowerCase();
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

// ---- User Center, Mastery Rank & Global Stats ----
function getAvatarInitial(nickname) {
  const s = String(nickname || '').trim();
  if (!s) return '七';
  return Array.from(s)[0] || '七';
}

function renderAdminBadgeHTML(isAdmin, extraClass = '') {
  if (!isAdmin) return '';
  return `<span class="admin-badge ${extraClass}" title="平台管理员">管理员</span>`;
}

function formatStudyDuration(totalSeconds, { compact = false } = {}) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (sec === 0) return '0 分钟';
  if (sec < 60) return `${sec} 秒`;
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) {
    if (compact) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
    return mins > 0 ? `${hrs} 小时 ${mins} 分钟` : `${hrs} 小时`;
  }
  if (mins < 10 && remSec > 0 && !compact) {
    return `${mins} 分 ${remSec} 秒`;
  }
  return compact ? `${mins} 分钟` : `${mins} 分钟`;
}

function getLiveMyStudySeconds(courseId = ACTIVE_COURSE?.course_id || 'pde') {
  const cid = courseId || 'pde';
  const stored = Number(currentUserProfile.course_study_seconds?.[cid]) || 0;
  return cid === (ACTIVE_COURSE?.course_id || 'pde') ? stored + pendingStudySeconds : stored;
}

async function flushStudyTime({ keepalive = false, minSeconds = 5, courseIdOverride = null } = {}) {
  if (!activeUserId || pendingStudySeconds < minSeconds) return;
  if (studyFlushInFlight && !keepalive) return;
  const targetCourseId = courseIdOverride || ACTIVE_COURSE?.course_id || 'pde';
  const delta = Math.min(180, pendingStudySeconds);
  pendingStudySeconds = Math.max(0, pendingStudySeconds - delta);
  studyFlushInFlight = true;
  try {
    const updatedTotal = await recordStudyTime(targetCourseId, delta, { keepalive });
    if (!currentUserProfile.course_study_seconds || typeof currentUserProfile.course_study_seconds !== 'object') {
      currentUserProfile.course_study_seconds = {};
    }
    const prevStored = Number(currentUserProfile.course_study_seconds[targetCourseId]) || 0;
    if (typeof updatedTotal === 'number' && updatedTotal >= 0) {
      currentUserProfile.course_study_seconds[targetCourseId] = Math.max(prevStored, updatedTotal);
      studyFirstFlushDone = true;
    } else if (keepalive) {
      currentUserProfile.course_study_seconds[targetCourseId] = prevStored + delta;
    }
  } catch (err) {
    // Re-queue unsent seconds (capped at 180s) only if still on the same course
    if (targetCourseId === (ACTIVE_COURSE?.course_id || 'pde')) {
      pendingStudySeconds = Math.min(180, pendingStudySeconds + delta);
    }
    console.warn('Study duration sync warning:', err);
  } finally {
    studyFlushInFlight = false;
    const durEl = document.getElementById('uc-stat-duration');
    if (durEl) durEl.textContent = formatStudyDuration(getLiveMyStudySeconds());
  }
}

function startStudyTimeTracker() {
  if (studyTimerInterval) clearInterval(studyTimerInterval);
  studyFirstFlushDone = false;
  studyTimerInterval = setInterval(() => {
    if (!activeUserId) return;
    if (document.visibilityState !== 'visible') return;
    pendingStudySeconds++;
    const ucModal = document.getElementById('modal-user-center');
    if (ucModal?.classList.contains('open')) {
      const durEl = document.getElementById('uc-stat-duration');
      if (durEl) durEl.textContent = formatStudyDuration(getLiveMyStudySeconds());
    }
    const threshold = studyFirstFlushDone ? 60 : 15;
    if (pendingStudySeconds >= threshold) {
      flushStudyTime({ keepalive: false, minSeconds: 5 });
    }
  }, 1000);

  if (!studyTimerBound) {
    studyTimerBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && activeUserId && pendingStudySeconds >= 5) {
        flushStudyTime({ keepalive: true, minSeconds: 5 });
      }
    });
    window.addEventListener('pagehide', () => {
      if (activeUserId && pendingStudySeconds >= 5) {
        flushStudyTime({ keepalive: true, minSeconds: 5 });
      }
    });
  }
}

function stopStudyTimeTracker() {
  if (activeUserId && pendingStudySeconds >= 5) {
    flushStudyTime({ keepalive: true, minSeconds: 5 });
  }
  if (studyTimerInterval) {
    clearInterval(studyTimerInterval);
    studyTimerInterval = null;
  }
  pendingStudySeconds = 0;
  studyFirstFlushDone = false;
}

function getCurrentCourseMasteryInfo() {
  const masteredCount = ALL_QUESTIONS.filter(q => store.isMastered(q.id)).length;
  return getMasteryRank(masteredCount, ALL_QUESTIONS.length);
}

function renderMasteryRankCardHTML(info) {
  const pctBar = Math.min(100, Math.max(0, info.pct));
  const nextHintHtml = info.isMax
    ? `<span class="uc-rank-next is-max">已达终极境界 · 本课程全部 ${info.total} 题 100% 满贯通关</span>`
    : `<span class="uc-rank-next">距下一境界 <strong>${escapeHtml(info.nextRank.code)} ${escapeHtml(info.nextRank.title)}</strong>（${escapeHtml(info.nextRank.rangeLabel)}）还需掌握 <strong>${info.remainingToNext}</strong> 题</span>`;

  const tiersGridHtml = MASTERY_RANKS.map(tier => {
    const isCurrent = tier.level === info.rank.level;
    const isUnlocked = tier.level <= info.rank.level;
    const stateLabel = isCurrent ? '当前境界' : (isUnlocked ? '已解锁' : '待解锁');
    return `
      <div class="uc-tier-item ${isCurrent ? 'is-current' : ''} ${isUnlocked ? 'is-unlocked' : 'is-locked'}">
        <div class="uc-tier-item-top">
          <span class="rank-pill rank-${tier.tone}">${escapeHtml(tier.code)} ${escapeHtml(tier.title)}</span>
          <span class="uc-tier-range">${escapeHtml(tier.rangeLabel)}</span>
        </div>
        <div class="uc-tier-item-foot">
          <span class="uc-tier-motto">${escapeHtml(tier.motto)}</span>
          <span class="uc-tier-state">${stateLabel}</span>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="uc-rank-top">
      <div class="uc-rank-title-wrap">
        <span class="uc-rank-eyebrow">${escapeHtml(ACTIVE_COURSE?.name || '当前课程')} · 刷题境界</span>
        <div class="uc-rank-main-line">
          <span class="rank-pill rank-pill-lg rank-${info.rank.tone}">${escapeHtml(info.rank.code)} ${escapeHtml(info.rank.title)}</span>
          <span class="uc-rank-pct">${escapeHtml(info.pctDisplay)}</span>
        </div>
      </div>
      <div class="uc-rank-count-tag">${info.mastered} / ${info.total} 题</div>
    </div>
    <div class="uc-rank-motto">${escapeHtml(info.rank.motto)}</div>
    <div class="uc-rank-bar-track" aria-label="刷题掌握进度">
      <div class="uc-rank-bar-fill rank-fill-${info.rank.tone}" style="width:${pctBar.toFixed(1)}%"></div>
    </div>
    <div class="uc-rank-foot">${nextHintHtml}</div>
    <details class="uc-tier-guide">
      <summary>查看全部 ${MASTERY_RANKS.length} 级刷题境界图鉴（0% 一窍不通 → 100% 大道至简）▾</summary>
      <div class="uc-tier-grid">${tiersGridHtml}</div>
    </details>
  `;
}

function updateUserCenterUI() {
  const nick = (currentUserProfile.nickname || '小七仔').trim() || '小七仔';
  const initial = getAvatarInitial(nick);
  const info = getCurrentCourseMasteryInfo();
  const wrongCount = store.getWrongIds().filter(id => QUESTION_BY_ID.has(id)).length;
  const notesCount = getCourseNotedQuestions(ALL_QUESTIONS, store).length;

  const topBtn = document.getElementById('btn-user-center');
  const topAvatar = document.getElementById('topbar-user-avatar');
  const topName = document.getElementById('topbar-user-nickname');
  const topAdmin = document.getElementById('topbar-admin-badge');
  const topRank = document.getElementById('topbar-user-rank');
  if (topBtn) topBtn.classList.toggle('is-admin', Boolean(currentUserProfile.is_admin));
  if (topAvatar) topAvatar.textContent = initial;
  if (topName) topName.textContent = nick;
  if (topAdmin) topAdmin.classList.toggle('hidden', !currentUserProfile.is_admin);
  if (topRank) {
    topRank.textContent = info.rank.title;
    topRank.className = `uc-btn-rank rank-pill rank-${info.rank.tone}`;
    topRank.title = `${info.rank.code} ${info.rank.title}（${info.pctDisplay}）`;
  }

  const ucBanner = document.querySelector('#modal-user-center .uc-profile-banner');
  const ucAvatar = document.getElementById('uc-avatar-lg');
  const ucName = document.getElementById('uc-display-nickname');
  const ucAdmin = document.getElementById('uc-admin-badge');
  const ucSeq = document.getElementById('uc-display-seq');
  const ucRankPill = document.getElementById('uc-display-rank-pill');
  const ucEmail = document.getElementById('uc-display-email');
  const ucRankCard = document.getElementById('uc-rank-card');
  const ucMastered = document.getElementById('uc-stat-mastered');
  const ucDuration = document.getElementById('uc-stat-duration');
  const ucWrongNotes = document.getElementById('uc-stat-wrong-notes');
  const ucRank = document.getElementById('uc-stat-rank');

  if (ucBanner) ucBanner.classList.toggle('is-admin', Boolean(currentUserProfile.is_admin));
  if (ucAvatar) ucAvatar.textContent = initial;
  if (ucName) ucName.textContent = nick;
  if (ucAdmin) ucAdmin.classList.toggle('hidden', !currentUserProfile.is_admin);
  if (ucSeq) {
    ucSeq.textContent = currentUserProfile.seq_no
      ? `第 ${String(currentUserProfile.seq_no).padStart(3, '0')} 号成员`
      : '海大认证成员';
  }
  if (ucRankPill) {
    ucRankPill.textContent = `${info.rank.code} ${info.rank.title}`;
    ucRankPill.className = `rank-pill rank-${info.rank.tone}`;
  }
  if (ucEmail) ucEmail.textContent = currentUserProfile.email || '';
  if (ucRankCard) {
    const wasGuideOpen = Boolean(ucRankCard.querySelector('.uc-tier-guide')?.open);
    ucRankCard.innerHTML = renderMasteryRankCardHTML(info);
    if (wasGuideOpen) {
      const det = ucRankCard.querySelector('.uc-tier-guide');
      if (det) det.open = true;
    }
  }
  if (ucMastered) ucMastered.textContent = `${info.mastered} / ${info.total} 题 (${info.pctDisplay})`;
  if (ucDuration) ucDuration.textContent = formatStudyDuration(getLiveMyStudySeconds());
  if (ucWrongNotes) ucWrongNotes.textContent = `${wrongCount} 题 / ${notesCount} 题`;
  if (ucRank) {
    if (Array.isArray(studyLeaderboard)) {
      const me = studyLeaderboard.find(r => r.is_me);
      const modeLabel = studyLeaderboardSort === 'duration' ? '时长' : '进度';
      ucRank.textContent = me ? `${modeLabel}第 ${me.rank} 名 / ${studyLeaderboard.length} 人` : `共 ${studyLeaderboard.length} 人在榜`;
    } else if (studyLeaderboardLoading) {
      ucRank.textContent = '加载中...';
    } else {
      ucRank.textContent = '查看榜单';
    }
  }
}

async function openUserCenterModal() {
  updateUserCenterUI();
  const nickInput = document.getElementById('input-uc-nickname');
  const msgEl = document.getElementById('uc-nickname-msg');
  if (nickInput) nickInput.value = currentUserProfile.nickname || '';
  if (msgEl) {
    msgEl.textContent = '';
    msgEl.className = 'uc-nickname-msg';
  }
  document.getElementById('modal-user-center')?.classList.add('open');

  // Refresh profile & live course rank in background
  if (!currentUserProfile.seq_no) {
    fetchMyUserProfile()
      .then(prof => {
        if (prof?.nickname) {
          currentUserProfile.nickname = prof.nickname;
          currentUserProfile.seq_no = prof.seq_no ?? currentUserProfile.seq_no;
          currentUserProfile.is_admin = Boolean(prof.is_admin);
          if (prof.course_study_seconds && typeof prof.course_study_seconds === 'object') {
            currentUserProfile.course_study_seconds = {
              ...(currentUserProfile.course_study_seconds || {}),
              ...prof.course_study_seconds
            };
          }
          if (nickInput && document.activeElement !== nickInput) nickInput.value = prof.nickname;
          updateUserCenterUI();
        }
      })
      .catch(() => {});
  }
  if (studyLeaderboard === null) {
    loadStudyLeaderboard(false);
  }
}

// ---- Global Stats & Badges Update (scoped to active course!) ----
function updateGlobalStats() {
  const wrongCount = store.getWrongIds().filter(id => QUESTION_BY_ID.has(id)).length;
  const rankInfo = getCurrentCourseMasteryInfo();
  const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  const basketScore = basketItems.reduce((s, it) => s + (Number(it.score) || 0), 0);

  document.getElementById('badge-total').textContent = String(ALL_QUESTIONS.length);
  document.getElementById('badge-wrong').textContent = String(wrongCount);
  document.getElementById('badge-paper').textContent = String(basketItems.length);

  document.getElementById('stat-papers').innerHTML = `${ALL_PAPERS.length}<small>套</small>`;
  document.getElementById('stat-questions').innerHTML = `${ALL_QUESTIONS.length}<small>道</small>`;
  document.getElementById('stat-mastered').innerHTML =
    `${rankInfo.mastered}<small>道</small><span class="stat-rank-mini rank-pill rank-${rankInfo.rank.tone}" title="当前刷题境界：${escapeHtml(rankInfo.rank.code)} ${escapeHtml(rankInfo.rank.title)}（${escapeHtml(rankInfo.pctDisplay)}）">${escapeHtml(rankInfo.rank.title)}</span>`;
  document.getElementById('stat-wrong').innerHTML = `${wrongCount}<small>道</small>`;
  document.getElementById('stat-basket').innerHTML = `${basketItems.length}<small>题 · ${basketScore}分</small>`;

  updateUserCenterUI();
  renderFloatingBasket();
}

// ---- Floating Vertically Draggable Question Basket (悬浮可移动试题篮) ----
function clampFloatingBasketPosition() {
  const root = document.getElementById('floating-basket-root');
  if (!root || floatingBasketBottomPx === null) return;
  const isMobile = window.innerWidth <= 860;
  const minBottom = isMobile ? 64 : 18;
  const maxBottom = Math.max(minBottom + 20, window.innerHeight - 125);
  floatingBasketBottomPx = Math.min(maxBottom, Math.max(minBottom, floatingBasketBottomPx));
  root.style.bottom = `${floatingBasketBottomPx}px`;
}

function renderFloatingBasket() {
  const root = document.getElementById('floating-basket-root');
  if (!root) return;

  const shouldShow = Boolean(activeUserId && bankLoaded && activeTab !== 'builder' && activeTab !== 'summary');
  root.classList.toggle('hidden', !shouldShow);
  if (!shouldShow) return;

  clampFloatingBasketPosition();

  const items = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  const totalScore = items.reduce((s, it) => s + (Number(it.score) || 0), 0);
  const summaryText = `${items.length} 题 · ${totalScore} 分`;

  const pill = document.getElementById('floating-basket-toggle');
  const pillCount = document.getElementById('fb-pill-count');
  const pillArrow = document.getElementById('fb-pill-arrow');
  const panel = document.getElementById('floating-basket-panel');
  const panelSummary = document.getElementById('fb-panel-summary');
  const listEl = document.getElementById('fb-panel-list');

  if (pill) pill.classList.toggle('has-items', items.length > 0);
  if (pillCount) pillCount.textContent = summaryText;
  if (pillArrow) pillArrow.textContent = floatingBasketOpen ? '▾' : '▴';
  if (panel) panel.classList.toggle('hidden', !floatingBasketOpen);
  if (panelSummary) {
    panelSummary.textContent = summaryText;
    panelSummary.classList.toggle('full', totalScore === 100 && items.length > 0);
  }

  if (!floatingBasketOpen || !listEl) return;

  if (!items.length) {
    listEl.innerHTML = `<div class="fb-empty">试题篮目前为空。<br>刷题时点击卡片右下角「+ 选入组卷」，即可随时在这里查看并一键移出已选题目。</div>`;
    return;
  }

  listEl.innerHTML = items.map((it, idx) => {
    const q = QUESTION_BY_ID.get(it.id);
    if (!q) return '';
    const snippet = stripLatexPreview(
      ACTIVE_COURSE.bilingual && bilingualMode === 'zh' && q.stem_zh ? q.stem_zh : q.stem,
      58
    );
    return `
      <div class="fb-item">
        <div class="fb-item-info">
          <div class="fb-item-meta">
            <strong>#${idx + 1}</strong>
            <span>${escapeHtml(formatPaperBadge(q))}</span>
            <span>· ${escapeHtml(q.question_type)}</span>
            <span>· ${it.score}分</span>
          </div>
          <div class="fb-item-stem">${escapeHtml(snippet)}</div>
        </div>
        <button type="button" class="fb-remove-btn" data-fb-remove="${escapeHtml(q.id)}" title="从试题篮移出本题">× 移出</button>
      </div>
    `;
  }).join('');
}

function initFloatingBasketEvents() {
  const root = document.getElementById('floating-basket-root');
  const toggleBtn = document.getElementById('floating-basket-toggle');
  const closeBtn = document.getElementById('fb-close-btn');
  const clearBtn = document.getElementById('fb-clear-btn');
  const gotoBtn = document.getElementById('fb-goto-builder-btn');
  const listEl = document.getElementById('fb-panel-list');

  if (!root || !toggleBtn) return;

  // Vertical drag along right screen edge (mouse + touch via Pointer Events)
  let dragStartY = 0;
  let dragStartBottom = 24;
  let isDragging = false;
  let didMove = false;

  toggleBtn.addEventListener('pointerdown', e => {
    if (e.button && e.button !== 0) return;
    isDragging = true;
    didMove = false;
    dragStartY = e.clientY;
    const rect = root.getBoundingClientRect();
    dragStartBottom = Math.max(18, window.innerHeight - rect.bottom);
    try { toggleBtn.setPointerCapture(e.pointerId); } catch {}
  });

  toggleBtn.addEventListener('pointermove', e => {
    if (!isDragging) return;
    const dy = dragStartY - e.clientY; // positive when dragging upward
    if (!didMove && Math.abs(dy) >= 6) {
      didMove = true;
      root.classList.add('dragging');
    }
    if (didMove) {
      floatingBasketBottomPx = dragStartBottom + dy;
      clampFloatingBasketPosition();
    }
  });

  const endDrag = e => {
    if (!isDragging) return;
    isDragging = false;
    root.classList.remove('dragging');
    try { toggleBtn.releasePointerCapture(e.pointerId); } catch {}
    if (!didMove) {
      floatingBasketOpen = !floatingBasketOpen;
      renderFloatingBasket();
    }
  };
  toggleBtn.addEventListener('pointerup', endDrag);
  toggleBtn.addEventListener('pointercancel', endDrag);
  toggleBtn.addEventListener('click', e => {
    if (e.detail === 0) {
      floatingBasketOpen = !floatingBasketOpen;
      renderFloatingBasket();
    }
  });

  closeBtn?.addEventListener('click', () => {
    floatingBasketOpen = false;
    renderFloatingBasket();
  });

  clearBtn?.addEventListener('click', () => {
    const items = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
    if (!items.length) return;
    if (!confirm(`确定清空当前试题篮中的全部 ${items.length} 道题目吗？`)) return;
    store.clearPaper();
    renderFloatingBasket();
    if (activeTab === 'practice') renderPracticeView();
    else if (activeTab === 'wrong') renderWrongView();
    else if (activeTab === 'knowledge') renderKnowledgeSection();
    showToast('已清空试题篮');
  });

  gotoBtn?.addEventListener('click', () => {
    floatingBasketOpen = false;
    switchTab('builder');
  });

  listEl?.addEventListener('click', e => {
    const rmBtn = e.target.closest('[data-fb-remove]');
    if (!rmBtn) return;
    const id = rmBtn.dataset.fbRemove;
    store.removeFromPaper(id);
    renderFloatingBasket();
    if (activeTab === 'practice') renderPracticeView();
    else if (activeTab === 'wrong') renderWrongView();
    else if (activeTab === 'knowledge') renderKnowledgeSection();
    showToast('已从试题篮移出本题');
  });
}

// ---- VIEW 2.5: Multi-Course Lecture Notes & Knowledge Summary (笔记与总结) ----
function renderNotesPdfView(bundle) {
  const chapters = bundle?.pdfChapters || [];
  const listEl = document.getElementById('notes-chapter-list');
  const dropdownEl = document.getElementById('notes-chapter-dropdown');
  const toggleLabelEl = document.getElementById('notes-chapter-toggle-label');
  const badgeEl = document.getElementById('notes-active-badge');
  const titleEl = document.getElementById('notes-active-title');
  const subEl = document.getElementById('notes-active-sub');
  const dlBtn = document.getElementById('btn-notes-download-chapter');
  const openBtn = document.getElementById('btn-notes-open-tab');
  const iframeEl = document.getElementById('notes-pdf-iframe');
  const dlAllSidebar = document.getElementById('btn-notes-download-all-sidebar');
  const dlAllHeader = document.getElementById('btn-notes-download-all-header');

  const activeCh = chapters.find(c => c.id === activeNotesChapterId) || chapters[0];
  const fullCh = chapters.find(c => c.isFull) || chapters[chapters.length - 1];
  if (!activeCh) return;

  if (fullCh) {
    const fullHref = fullCh.downloadUrl || fullCh.file;
    if (dlAllSidebar) {
      dlAllSidebar.href = fullHref;
      dlAllSidebar.setAttribute('download', fullCh.downloadName || '完整笔记.pdf');
    }
    if (dlAllHeader) {
      dlAllHeader.href = fullHref;
      dlAllHeader.setAttribute('download', fullCh.downloadName || '完整笔记.pdf');
    }
  }

  if (toggleLabelEl) {
    toggleLabelEl.textContent = `当前阅读：${activeCh.title} ▾`;
  }
  if (dropdownEl && window.innerWidth <= 960 && !dropdownEl.dataset.userToggled) {
    dropdownEl.open = false;
  }

  if (listEl) {
    listEl.innerHTML = chapters.map(ch => {
      const isAct = ch.id === activeCh.id;
      const dlHref = ch.downloadUrl || ch.file;
      return `
        <div class="notes-chapter-row ${isAct ? 'active' : ''} ${ch.isFull ? 'is-full' : ''}">
          <button type="button" class="notes-chapter-pick" data-notes-ch="${escapeHtml(ch.id)}">
            <span class="notes-chapter-title">${escapeHtml(ch.title)}</span>
            <span class="notes-chapter-sub">${escapeHtml(ch.subtitle)}</span>
          </button>
          <a class="notes-chapter-dl" href="${escapeHtml(dlHref)}" download="${escapeHtml(ch.downloadName)}" title="导出 ${escapeHtml(ch.title)} PDF">导出</a>
        </div>
      `;
    }).join('');
  }

  if (badgeEl) badgeEl.textContent = activeCh.label;
  if (titleEl) titleEl.textContent = activeCh.title;
  if (subEl) subEl.textContent = activeCh.subtitle;
  if (dlBtn) {
    dlBtn.href = activeCh.downloadUrl || activeCh.file;
    dlBtn.setAttribute('download', activeCh.downloadName);
    dlBtn.textContent = activeCh.isFull ? '导出完整版 PDF' : '导出本章 PDF';
  }
  if (openBtn) {
    openBtn.href = activeCh.file;
  }
  if (iframeEl) {
    const desiredSrc = activeCh.file ? `${activeCh.file}#view=FitH` : 'about:blank';
    if (iframeEl.dataset.loadedSrc !== desiredSrc) {
      iframeEl.dataset.loadedSrc = desiredSrc;
      iframeEl.src = desiredSrc;
    }
    iframeEl.title = `${activeCh.title} 完整笔记 PDF`;
  }
}

function renderSummaryView() {
  const modeBarEl = document.getElementById('summary-mode-bar');
  const modeActionsEl = document.getElementById('summary-mode-actions');
  const fullTopBtn = document.getElementById('btn-download-full-notes-top');
  const emptyEl = document.getElementById('summary-course-empty');
  const knowledgePaneEl = document.getElementById('summary-knowledge-pane');
  const notesPaneEl = document.getElementById('summary-notes-pane');
  const personalPaneEl = document.getElementById('summary-personal-pane');
  const sidebarEl = document.getElementById('summary-sidebar');
  const tocEl = document.getElementById('summary-toc');
  const mainEl = document.getElementById('summary-main');
  if (!tocEl || !mainEl) return;

  const bundle = getActiveCourseNotesBundle();
  const hasNotesBundle = Boolean(bundle && (bundle.sections?.length || bundle.pdfChapters?.length));
  const fullChapter = bundle?.pdfChapters?.find(c => c.isFull) || bundle?.pdfChapters?.[bundle.pdfChapters.length - 1] || null;
  modeBarEl?.classList.remove('hidden');

  const badgeEl = document.getElementById('badge-personal-notes');
  if (badgeEl) {
    badgeEl.textContent = String(getCourseNotedQuestions(ALL_QUESTIONS, store).length);
  }

  document.querySelectorAll('#summary-subtab-switch [data-summary-subtab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.summarySubtab === summarySubTab);
  });

  if (fullTopBtn && fullChapter) {
    fullTopBtn.href = fullChapter.downloadUrl || fullChapter.file;
    fullTopBtn.setAttribute('download', fullChapter.downloadName || `${ACTIVE_COURSE?.name || '课程'}-完整笔记.pdf`);
  }

  // Top-right full lecture notes PDF download shortcut when active course has a full notes PDF
  if (modeActionsEl) {
    modeActionsEl.classList.toggle('hidden', !fullChapter || summarySubTab === 'personal');
  }

  // Personal Notes subtab works across ALL courses!
  if (summarySubTab === 'personal') {
    emptyEl?.classList.add('hidden');
    knowledgePaneEl?.classList.add('hidden');
    notesPaneEl?.classList.add('hidden');
    personalPaneEl?.classList.remove('hidden');
    renderPersonalNotesView(personalPaneEl, {
      course: ACTIVE_COURSE,
      chapterTree: CHAPTER_KP_TREE,
      allQuestions: ALL_QUESTIONS,
      store,
      state: personalNotesState,
      isExporting: isExportingPersonalPdf
    });
    return;
  }

  personalPaneEl?.classList.add('hidden');

  if (!hasNotesBundle) {
    knowledgePaneEl?.classList.add('hidden');
    notesPaneEl?.classList.add('hidden');
    if (emptyEl) {
      emptyEl.classList.remove('hidden');
      emptyEl.innerHTML = `
        <div class="empty-state" style="padding:48px 24px;">
          <h3>当前课程「${escapeHtml(ACTIVE_COURSE?.name || '')}」暂未收录官方讲义与知识点总结</h3>
          <p style="margin:8px 0 18px;color:var(--text-muted);">你可以点击上方「个人笔记」汇总导出本课程所有个人笔记，或切换至《数学物理方程》查看讲义总结与完整笔记 PDF。</p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="btn-switch-to-personal-notes">查看本课程个人笔记 →</button>
            <button type="button" class="btn" id="btn-switch-to-pde-summary">切换至《数学物理方程》</button>
          </div>
        </div>
      `;
    }
    return;
  }

  emptyEl?.classList.add('hidden');

  if (summarySubTab === 'notes') {
    knowledgePaneEl?.classList.add('hidden');
    notesPaneEl?.classList.remove('hidden');
    renderNotesPdfView(bundle);
    return;
  }

  notesPaneEl?.classList.add('hidden');
  knowledgePaneEl?.classList.remove('hidden');
  if (sidebarEl) sidebarEl.classList.remove('hidden');

  // Count live course questions per KP for clickable "刷对应历年真题" buttons
  const kpCountMap = new Map();
  ALL_QUESTIONS.forEach(q => {
    (q.knowledge_points || []).forEach(kp => {
      kpCountMap.set(kp, (kpCountMap.get(kp) || 0) + 1);
    });
  });

  const sectionsList = bundle.sections || [];
  const metaInfo = bundle.meta || {
    badge: '核心公式 · 速查',
    title: `《${ACTIVE_COURSE?.name || ''}》知识点总结`,
    subtitle: '横向三线对照表 · 分章核心公式速查'
  };

  const kw = summarySearchQuery.trim().toLowerCase();
  const filtered = sectionsList.filter(sec => {
    if (summaryFilterGroup !== 'all' && sec.group !== summaryFilterGroup) return false;
    if (!kw) return true;
    const blob = [
      sec.title,
      sec.subtitle,
      sec.badge,
      ...(sec.relatedKPs || []),
      ...sec.blocks.map(b => `${b.title || ''} ${b.summary || ''} ${b.body || ''} ${b.markdown || ''} ${(b.tags || []).join(' ')}`)
    ]
      .join(' ')
      .toLowerCase();
    return blob.includes(kw);
  });

  // Render TOC (collapsible dropdown — vertical list, never horizontal scroll)
  const tocDropdown = document.getElementById('summary-toc-dropdown');
  const tocToggleLabel = document.getElementById('summary-toc-toggle-label');
  if (tocToggleLabel) {
    const groupText =
      summaryFilterGroup === 'compare'
        ? '横向对比总表'
        : summaryFilterGroup === 'chapter'
          ? '分章知识点'
          : '全部专题目录';
    tocToggleLabel.textContent = `${groupText}（共 ${filtered.length} 项）▾`;
  }
  if (tocDropdown && window.innerWidth <= 960 && !tocDropdown.dataset.userToggled) {
    tocDropdown.open = false;
  }

  if (!filtered.length) {
    tocEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:8px 4px;">无匹配章节</div>`;
  } else {
    let lastGroup = '';
    tocEl.innerHTML = filtered
      .map(sec => {
        let groupHeader = '';
        if (sec.groupLabel !== lastGroup) {
          lastGroup = sec.groupLabel;
          groupHeader = `<div class="summary-toc-group">${escapeHtml(sec.groupLabel)}</div>`;
        }
        return `${groupHeader}<a href="#sec-${escapeHtml(sec.id)}" class="summary-toc-link ${sec.group === 'compare' ? 'is-compare' : ''}" data-toc-target="sec-${escapeHtml(sec.id)}"><span class="summary-toc-text">${escapeHtml(sec.title)}</span></a>`;
      })
      .join('');
  }

  const toggleAllBtn = document.getElementById('btn-summary-toggle-all');
  if (toggleAllBtn) {
    toggleAllBtn.textContent = summaryAllCollapsed ? '展开全部' : '收起全部';
  }

  // Render Main Content
  const heroHtml = `
    <div class="summary-hero">
      <span class="summary-hero-badge">${escapeHtml(metaInfo.badge || '核心公式 · 速查')}</span>
      <h2>${escapeHtml(metaInfo.title || '')}</h2>
      <p>${escapeHtml(metaInfo.subtitle || '')}</p>
    </div>
  `;

  if (!filtered.length) {
    mainEl.innerHTML =
      heroHtml +
      `<div class="empty-state"><h3>未找到包含「${escapeHtml(summarySearchQuery)}」的知识点</h3><p>试试更换关键词或清空搜索框查看本课程全部知识点总结。</p></div>`;
    return;
  }

  const sectionsHtml = filtered
    .map(sec => {
      const blocksHtml = sec.blocks
        .map(blk => {
          if (blk.type === 'callout') {
            return `
              <div class="summary-callout tone-${escapeHtml(blk.tone || 'exam')}">
                <div class="summary-callout-title">${renderMathHTML(blk.title)}</div>
                <div class="summary-card-body">${renderMathHTML(blk.body)}</div>
              </div>
            `;
          }
          if (blk.type === 'details') {
            return `
              <details class="summary-details">
                <summary>${renderMathHTML(blk.summary)}</summary>
                <div class="summary-details-body">${renderMathHTML(blk.markdown)}</div>
              </details>
            `;
          }
          const tagsHtml = (blk.tags || [])
            .map(t => `<span class="summary-tag">${escapeHtml(t)}</span>`)
            .join('');
          return `
            <div class="summary-card">
              <div class="summary-card-head">
                <div class="summary-card-title">${renderMathHTML(blk.title)}</div>
                ${tagsHtml ? `<div class="summary-card-tags">${tagsHtml}</div>` : ''}
              </div>
              <div class="summary-card-body">${renderMathHTML(blk.markdown)}</div>
            </div>
          `;
        })
        .join('');

      const kpButtons = (sec.relatedKPs || [])
        .filter(kp => (kpCountMap.get(kp) || 0) > 0)
        .map(
          kp =>
            `<button type="button" class="summary-kp-btn" data-summary-kp="${escapeHtml(kp)}">${escapeHtml(kp)} (${kpCountMap.get(kp)}题) →</button>`
        )
        .join('');

      return `
        <article class="summary-section ${sec.group === 'compare' ? 'is-compare' : ''}" id="sec-${escapeHtml(sec.id)}">
          <details class="summary-sec-collapse" ${summaryAllCollapsed ? '' : 'open'}>
            <summary class="summary-section-head">
              <div class="summary-sec-head-main">
                <span class="summary-sec-badge">${escapeHtml(sec.badge)}</span>
                <h3 class="summary-sec-title">${escapeHtml(sec.title)}</h3>
                <p class="summary-sec-sub">${escapeHtml(sec.subtitle)}</p>
              </div>
              <span class="summary-sec-chevron" aria-hidden="true">▾</span>
            </summary>
            <div class="summary-sec-body">
              <div class="summary-blocks">${blocksHtml}</div>
              ${
                kpButtons
                  ? `<div class="summary-practice-bar"><span class="summary-practice-label">刷对应历年真题：</span>${kpButtons}</div>`
                  : ''
              }
            </div>
          </details>
        </article>
      `;
    })
    .join('');

  mainEl.innerHTML = heroHtml + sectionsHtml;
}

function initSummaryEvents() {
  const subtabSwitch = document.getElementById('summary-subtab-switch');
  const emptyEl = document.getElementById('summary-course-empty');
  const searchInput = document.getElementById('summary-search-input');
  const pillsWrap = document.getElementById('summary-filter-pills');
  const tocEl = document.getElementById('summary-toc');
  const tocDropdown = document.getElementById('summary-toc-dropdown');
  const notesDropdown = document.getElementById('notes-chapter-dropdown');
  const notesListEl = document.getElementById('notes-chapter-list');
  const toggleAllBtn = document.getElementById('btn-summary-toggle-all');
  const mainEl = document.getElementById('summary-main');

  subtabSwitch?.addEventListener('click', e => {
    const btn = e.target.closest('[data-summary-subtab]');
    if (!btn) return;
    summarySubTab = btn.dataset.summarySubtab || 'summary';
    renderSummaryView();
  });

  tocDropdown?.addEventListener('toggle', () => {
    tocDropdown.dataset.userToggled = '1';
  });

  notesDropdown?.addEventListener('toggle', () => {
    notesDropdown.dataset.userToggled = '1';
  });

  notesListEl?.addEventListener('click', e => {
    const pickBtn = e.target.closest('[data-notes-ch]');
    if (!pickBtn) return;
    activeNotesChapterId = pickBtn.dataset.notesCh || 'ch1';
    if (notesDropdown && window.innerWidth <= 960) {
      notesDropdown.open = false;
    }
    const bundle = getActiveCourseNotesBundle();
    if (bundle) renderNotesPdfView(bundle);
  });

  toggleAllBtn?.addEventListener('click', () => {
    summaryAllCollapsed = !summaryAllCollapsed;
    document.querySelectorAll('#summary-main .summary-sec-collapse').forEach(d => {
      d.open = !summaryAllCollapsed;
    });
    toggleAllBtn.textContent = summaryAllCollapsed ? '展开全部' : '收起全部';
  });

  searchInput?.addEventListener('input', e => {
    summarySearchQuery = e.target.value || '';
    renderSummaryView();
  });

  pillsWrap?.addEventListener('click', e => {
    const btn = e.target.closest('[data-summary-group]');
    if (!btn) return;
    summaryFilterGroup = btn.dataset.summaryGroup || 'all';
    pillsWrap.querySelectorAll('.summary-pill').forEach(p => {
      p.classList.toggle('active', p === btn);
    });
    renderSummaryView();
  });

  tocEl?.addEventListener('click', e => {
    const link = e.target.closest('[data-toc-target]');
    if (!link) return;
    e.preventDefault();
    const target = document.getElementById(link.dataset.tocTarget);
    if (target) {
      const details = target.querySelector('.summary-sec-collapse');
      if (details) details.open = true;
      if (tocDropdown && window.innerWidth <= 960) {
        tocDropdown.open = false;
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  const handleSwitchPde = async e => {
    if (e.target.closest('#btn-switch-to-personal-notes')) {
      summarySubTab = 'personal';
      renderSummaryView();
      return;
    }
    const switchPdeBtn = e.target.closest('#btn-switch-to-pde-summary');
    if (switchPdeBtn) {
      const pdeCourse = COURSE_CATALOG.find(c => c.course_id === PDE_NOTES_META.courseId);
      if (pdeCourse) {
        await activateCourse(pdeCourse);
        showToast('已切换至《数学物理方程》笔记与知识点总结');
      }
    }
  };
  emptyEl?.addEventListener('click', handleSwitchPde);

  // Personal Notes subtab event delegation (search, filter, inline edit, select, export PDF)
  const personalPaneEl = document.getElementById('summary-personal-pane');
  let pnSearchTimer = null;

  personalPaneEl?.addEventListener('input', e => {
    if (e.target.id === 'pn-title-input') {
      personalNotesState.customTitleByCourse[ACTIVE_COURSE?.course_id || 'pde'] = e.target.value;
      return;
    }
    if (e.target.id === 'pn-search-input') {
      clearTimeout(pnSearchTimer);
      pnSearchTimer = setTimeout(() => {
        personalNotesState.search = e.target.value || '';
        renderSummaryView();
      }, 160);
      return;
    }
    if (e.target.matches('textarea[data-pn-edit-id]')) {
      const qid = e.target.dataset.pnEditId;
      const val = e.target.value;
      store.setNote(qid, val);
      const card = e.target.closest('.pn-card');
      if (card) {
        let preview = card.querySelector('.pn-math-preview');
        if (/\$[^$\n]+\$/.test(val)) {
          if (!preview) {
            preview = document.createElement('div');
            preview.className = 'pn-math-preview';
            e.target.insertAdjacentElement('afterend', preview);
          }
          preview.innerHTML = `<span class="pn-preview-tag">公式预览</span><div class="pn-preview-content">${renderMathHTML(val)}</div>`;
        } else if (preview) {
          preview.remove();
        }
      }
      const badgeEl = document.getElementById('badge-personal-notes');
      if (badgeEl) badgeEl.textContent = String(getCourseNotedQuestions(ALL_QUESTIONS, store).length);
    }
  });

  personalPaneEl?.addEventListener('change', e => {
    if (e.target.id === 'pn-chapter-filter') {
      personalNotesState.chapter = e.target.value || 'ALL';
      renderSummaryView();
      return;
    }
    if (e.target.id === 'pn-include-answer') {
      personalNotesState.includeAnswer = e.target.checked;
      return;
    }
    if (e.target.matches('input[data-pn-select]')) {
      const qid = e.target.dataset.pnSelect;
      if (e.target.checked) personalNotesState.deselectedIds.delete(qid);
      else personalNotesState.deselectedIds.add(qid);
      renderSummaryView();
    }
  });

  personalPaneEl?.addEventListener('click', async e => {
    if (e.target.closest('[data-pn-goto-practice]')) {
      switchTab('practice');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const layoutBtn = e.target.closest('[data-pn-layout]');
    if (layoutBtn) {
      personalNotesState.layout = layoutBtn.dataset.pnLayout === 'notes_only' ? 'notes_only' : 'question_then_note';
      renderSummaryView();
      return;
    }

    const selAllBtn = e.target.closest('[data-pn-select-all]');
    if (selAllBtn) {
      const selectAll = selAllBtn.dataset.pnSelectAll === '1';
      const visibleCards = personalPaneEl.querySelectorAll('.pn-card[data-pn-qid]');
      visibleCards.forEach(c => {
        const qid = c.dataset.pnQid;
        if (selectAll) personalNotesState.deselectedIds.delete(qid);
        else personalNotesState.deselectedIds.add(qid);
      });
      renderSummaryView();
      return;
    }

    const locBtn = e.target.closest('[data-pn-locate]');
    if (locBtn) {
      const qid = locBtn.dataset.pnLocate;
      const q = QUESTION_BY_ID.get(qid);
      if (!q) return;
      filterState.search = '';
      filterState.type = 'ALL';
      filterState.mode = 'ALL';
      filterState.paper = q.paper_id;
      filterState.status = 'ALL';
      filterState.chapter = 'ALL';
      filterState.kps = [];
      openNoteIds.add(qid);
      currentPage = 1;
      const sInp = document.getElementById('filter-search');
      if (sInp) sInp.value = '';
      renderFilterSidebar();
      switchTab('practice');
      requestAnimationFrame(() => {
        document.querySelector(`.q-card[data-qid="${CSS.escape(qid)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return;
    }

    const clrBtn = e.target.closest('[data-pn-clear]');
    if (clrBtn) {
      const qid = clrBtn.dataset.pnClear;
      if (!confirm('确定清空本题的个人文字笔记吗？')) return;
      store.setNote(qid, '');
      personalNotesState.deselectedIds.delete(qid);
      renderSummaryView();
      showToast('已清空本题笔记');
      return;
    }

    if (e.target.closest('#btn-export-personal-pdf')) {
      await exportPersonalNotesPDF();
    }
  });

  mainEl?.addEventListener('click', async e => {
    const kpBtn = e.target.closest('[data-summary-kp]');
    if (kpBtn) {
      const kp = kpBtn.dataset.summaryKp;
      filterState.search = '';
      filterState.type = 'ALL';
      filterState.mode = 'ALL';
      filterState.paper = 'ALL';
      filterState.status = 'ALL';
      filterState.chapter = 'ALL';
      filterState.kps = [kp];
      currentPage = 1;
      const sInp = document.getElementById('filter-search');
      if (sInp) sInp.value = '';
      renderFilterSidebar();
      switchTab('practice');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`已切换至「${kp}」历年真题专项练习`);
      return;
    }
    await handleSwitchPde(e);
  });
}

// ---- Sidebar Filters Rendering (Concise Titles & Collapsible Paper Folders) ----
function getShortCollegeTag(college) {
  const c = String(college || '');
  if (c.includes('海德')) return '海德';
  if (c.includes('数学')) return '数院';
  return '';
}

function formatPaperShortTitle(p, { omitYear = false, showCollege = false } = {}) {
  if (ACTIVE_COURSE.course_id === 'pde') {
    const col = getShortCollegeTag(p.college);
    const vText = `${p.variant || 'A'}卷`;
    const needCol = col && (showCollege || Number(p.year) >= 2022);
    const tail = needCol ? `${vText} · ${col}` : vText;
    return omitYear ? tail : `${p.year} ${tail}`;
  }

  const cat = getPaperCategory(p);
  const v = String(p.variant || '').trim();
  const title = String(p.paper_title || '');
  if (cat === 'assignment') {
    return v || p.paper_id;
  }
  if (cat === 'tutorial') {
    const m = v.match(/tutorial\s*(\d+)/i);
    return m ? `${p.year} Tut ${m[1]}` : `${p.year} ${v || 'Tut'}`;
  }
  if (cat === 'test') {
    const yr = /2024\s*\/\s*2025/.test(title) ? '24/25' : String(p.year || '');
    return `${yr} ${v}`.trim();
  }
  // Exam / Practice
  if (/practice/i.test(v)) return `${p.year} 模拟卷`;
  const col = getShortCollegeTag(p.college || title);
  const isSingleLetter = /^[A-Z]$/.test(v);
  return `${p.year} 期末${isSingleLetter ? v : ''}${col ? ` · ${col}` : ''}`;
}

function formatPaperBadge(q) {
  if (ACTIVE_COURSE.course_id === 'pde') {
    const col = getShortCollegeTag(q.college);
    if (col && Number(q.year) >= 2022) {
      return `${q.year} ${q.variant}卷·${col}`;
    }
    return `${q.year} 秋 ${q.variant}卷`;
  }
  return formatPaperShortTitle(q);
}

function formatActivePaperFilterLabel(paperVal) {
  if (paperVal === 'RECENT_5') return '近5年真题';
  if (paperVal.startsWith('YEAR:')) return `${paperVal.slice(5)}年全部`;
  if (paperVal === 'ONLY_EXAMS') return '仅期末/模拟';
  if (paperVal === 'ONLY_TESTS') return '仅阶段测试';
  if (paperVal === 'ONLY_ASSIGNMENTS') return '仅 Assignment';
  if (paperVal === 'ONLY_TUTORIALS') return '仅 Tutorial';
  const found = ALL_PAPERS.find(p => p.paper_id === paperVal);
  return found ? formatPaperShortTitle(found) : paperVal;
}

function renderPaperFolderTreeHTML() {
  const activeVal = filterState.paper;

  if (ACTIVE_COURSE.course_id === 'pde') {
    // Group PDE papers cleanly by year (newest first)
    const yearMap = new Map();
    ALL_PAPERS.forEach(p => {
      const yr = Number(p.year) || 0;
      if (!yearMap.has(yr)) yearMap.set(yr, []);
      yearMap.get(yr).push(p);
    });
    const years = Array.from(yearMap.keys()).sort((a, b) => b - a);
    const recentYears = years.filter(y => y >= 2020);
    const olderYears = years.filter(y => y < 2020);

    const renderYearFolder = yr => {
      const list = (yearMap.get(yr) || []).slice().sort((a, b) => {
        const va = String(a.variant || '');
        const vb = String(b.variant || '');
        if (va !== vb) return va.localeCompare(vb);
        return String(a.college || '').localeCompare(String(b.college || ''), 'zh');
      });
      const collegesInYear = new Set(list.map(p => getShortCollegeTag(p.college)).filter(Boolean));
      const showCol = collegesInYear.size > 1 || yr >= 2022;
      const folderKey = `year:${yr}`;
      const isYearAll = activeVal === `YEAR:${yr}`;
      const hasSelectedPaper = list.some(p => p.paper_id === activeVal);
      const isOpen = expandedPaperFolders.has(folderKey) || hasSelectedPaper;

      const subItemsHtml = isOpen
        ? `<div class="pf-children">
            ${list.map(p => `
              <button type="button" class="pf-item ${activeVal === p.paper_id ? 'active' : ''}" data-paper-pick="${escapeHtml(p.paper_id)}">
                <span class="pf-item-name">${escapeHtml(formatPaperShortTitle(p, { omitYear: true, showCollege: showCol }))}</span>
                <span class="pf-item-cnt">${p.questions.length}题</span>
              </button>
            `).join('')}
          </div>`
        : '';

      return `
        <div class="pf-folder ${isOpen ? 'open' : ''} ${hasSelectedPaper || isYearAll ? 'has-active' : ''}">
          <div class="pf-folder-row">
            <button type="button" class="pf-folder-toggle" data-paper-folder="${escapeHtml(folderKey)}" aria-expanded="${isOpen ? 'true' : 'false'}">
              <span class="pf-caret">${isOpen ? '▾' : '▸'}</span>
              <span class="pf-folder-name">${yr}年</span>
              <span class="pf-folder-cnt">${list.length}套</span>
            </button>
            <button type="button" class="pf-folder-all ${isYearAll ? 'active' : ''}" data-paper-pick="YEAR:${yr}" title="查看 ${yr} 年全部试卷">全部</button>
          </div>
          ${subItemsHtml}
        </div>
      `;
    };

    const olderCount = olderYears.reduce((sum, y) => sum + (yearMap.get(y)?.length || 0), 0);
    const hasOlderSelected = olderYears.some(y =>
      activeVal === `YEAR:${y}` || (yearMap.get(y) || []).some(p => p.paper_id === activeVal)
    );
    const olderOpen = expandedPaperFolders.has('older_years') || hasOlderSelected;
    const olderHtml = olderYears.length
      ? `
        <div class="pf-folder pf-archive-folder ${olderOpen ? 'open' : ''}">
          <div class="pf-folder-row">
            <button type="button" class="pf-folder-toggle" data-paper-folder="older_years" aria-expanded="${olderOpen ? 'true' : 'false'}">
              <span class="pf-caret">${olderOpen ? '▾' : '▸'}</span>
              <span class="pf-folder-name">更早年份 (${olderYears[olderYears.length - 1]}–${olderYears[0]})</span>
              <span class="pf-folder-cnt">${olderCount}套</span>
            </button>
          </div>
          ${olderOpen ? `<div class="pf-nested-years">${olderYears.map(renderYearFolder).join('')}</div>` : ''}
        </div>
      `
      : '';

    return `
      <div class="pf-quick-row">
        <button type="button" class="pf-quick-btn ${activeVal === 'ALL' ? 'active' : ''}" data-paper-pick="ALL">全部 <span class="chip-cnt">${ALL_PAPERS.length}套</span></button>
        <button type="button" class="pf-quick-btn ${activeVal === 'RECENT_5' ? 'active' : ''}" data-paper-pick="RECENT_5">近5年</button>
      </div>
      <div class="pf-folder-list">
        ${recentYears.map(renderYearFolder).join('')}
        ${olderHtml}
      </div>
    `;
  }

  // Non-PDE courses (e.g., Bayesian): group cleanly into collapsible category folders
  const catDefs = [
    { key: 'exam', label: '期末与模拟', filterCode: 'ONLY_EXAMS' },
    { key: 'test', label: '阶段测试', filterCode: 'ONLY_TESTS' },
    { key: 'assignment', label: 'Assignment', filterCode: 'ONLY_ASSIGNMENTS' },
    { key: 'tutorial', label: 'Tutorial', filterCode: 'ONLY_TUTORIALS' }
  ];

  const foldersHtml = catDefs
    .map(def => {
      const list = ALL_PAPERS.filter(p => getPaperCategory(p) === def.key);
      if (!list.length) return '';
      const folderKey = `cat:${def.key}`;
      const isCatAll = activeVal === def.filterCode;
      const hasSelectedPaper = list.some(p => p.paper_id === activeVal);
      const isOpen = expandedPaperFolders.has(folderKey) || hasSelectedPaper;

      const subItemsHtml = isOpen
        ? `<div class="pf-children">
            ${list.map(p => `
              <button type="button" class="pf-item ${activeVal === p.paper_id ? 'active' : ''}" data-paper-pick="${escapeHtml(p.paper_id)}">
                <span class="pf-item-name">${escapeHtml(formatPaperShortTitle(p))}</span>
                <span class="pf-item-cnt">${p.questions.length}题</span>
              </button>
            `).join('')}
          </div>`
        : '';

      return `
        <div class="pf-folder ${isOpen ? 'open' : ''} ${hasSelectedPaper || isCatAll ? 'has-active' : ''}">
          <div class="pf-folder-row">
            <button type="button" class="pf-folder-toggle" data-paper-folder="${escapeHtml(folderKey)}" aria-expanded="${isOpen ? 'true' : 'false'}">
              <span class="pf-caret">${isOpen ? '▾' : '▸'}</span>
              <span class="pf-folder-name">${escapeHtml(def.label)}</span>
              <span class="pf-folder-cnt">${list.length}套</span>
            </button>
            <button type="button" class="pf-folder-all ${isCatAll ? 'active' : ''}" data-paper-pick="${escapeHtml(def.filterCode)}" title="仅看全部${escapeHtml(def.label)}">全部</button>
          </div>
          ${subItemsHtml}
        </div>
      `;
    })
    .join('');

  return `
    <div class="pf-quick-row">
      <button type="button" class="pf-quick-btn ${activeVal === 'ALL' ? 'active' : ''}" data-paper-pick="ALL">全部试卷 <span class="chip-cnt">${ALL_PAPERS.length}套</span></button>
    </div>
    <div class="pf-folder-list">
      ${foldersHtml}
    </div>
  `;
}

function renderFilterSidebar() {
  const typeWrap = document.getElementById('filter-type-chips');
  let chipsHtml = `<button class="filter-chip ${filterState.type === 'ALL' ? 'active' : ''}" data-type="ALL">全部 <span class="chip-cnt">${ALL_QUESTIONS.length}</span></button>`;
  ALL_TYPES.forEach(t => {
    chipsHtml += `<button class="filter-chip ${filterState.type === t.name ? 'active' : ''}" data-type="${escapeHtml(t.name)}">${escapeHtml(t.name)} <span class="chip-cnt">${t.count}</span></button>`;
  });
  typeWrap.innerHTML = chipsHtml;

  const modeGroup = document.getElementById('filter-mode-group');
  const modeWrap = document.getElementById('filter-mode-chips');
  const theoryCount = ALL_QUESTIONS.filter(q => q.question_mode === 'theory').length;
  const codeCount = ALL_QUESTIONS.filter(q => q.question_mode === 'code').length;
  const hasModes = theoryCount > 0 || codeCount > 0;
  if (modeGroup && modeWrap) {
    modeGroup.classList.toggle('hidden', !hasModes);
    if (hasModes) {
      modeWrap.innerHTML = `
        <button class="filter-chip ${filterState.mode === 'ALL' ? 'active' : ''}" data-qmode="ALL">全部 <span class="chip-cnt">${ALL_QUESTIONS.length}</span></button>
        <button class="filter-chip ${filterState.mode === 'theory' ? 'active' : ''}" data-qmode="theory">理论题 <span class="chip-cnt">${theoryCount}</span></button>
        <button class="filter-chip ${filterState.mode === 'code' ? 'active' : ''}" data-qmode="code">代码题 <span class="chip-cnt">${codeCount}</span></button>
      `;
    }
  }

  const paperTreeWrap = document.getElementById('filter-paper-tree');
  if (paperTreeWrap) {
    paperTreeWrap.innerHTML = renderPaperFolderTreeHTML();
  }

  const treeWrap = document.getElementById('filter-kp-tree');
  treeWrap.innerHTML = CHAPTER_KP_TREE.map(ch => {
    const chActive = filterState.chapter === ch.chapter && filterState.kps.length === 0;
    const subHtml = ch.kps.map(kp => `
      <button class="kp-item-btn ${filterState.kps.includes(kp.name) ? 'active' : ''}" data-kp="${escapeHtml(kp.name)}">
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

// ---- Bilingual & Figure & Appendix Card Helpers ----
function renderFiguresHTML(figures, role, langMode) {
  const list = (figures || []).filter(f => (!role || f.role === role) && f.data_url);
  if (!list.length) return '';
  return `
    <div class="q-figures-grid">
      ${list.map(f => {
        let cap = '';
        if (langMode === 'zh') cap = f.caption_zh || f.caption_en || '';
        else if (langMode === 'en') cap = f.caption_en || f.caption_zh || '';
        else cap = [f.caption_en, f.caption_zh].filter(Boolean).join(' / ');
        return `
          <figure class="q-fig-card">
            <img src="${f.data_url}" alt="${escapeHtml(cap)}" loading="lazy">
            ${cap ? `<figcaption>${escapeHtml(cap)}</figcaption>` : ''}
          </figure>
        `;
      }).join('')}
    </div>
  `;
}

function renderBilingualTextHTML(enText, zhText, langMode, zhLabel = '中文翻译') {
  if (!ACTIVE_COURSE.bilingual || !zhText) {
    return renderMathHTML(enText);
  }
  if (langMode === 'en') {
    return renderMathHTML(enText);
  }
  if (langMode === 'zh') {
    return renderMathHTML(zhText);
  }
  return `
    <div>${renderMathHTML(enText)}</div>
    <div class="bilingual-zh-box">
      <span class="bilingual-zh-label">${escapeHtml(zhLabel)}</span>
      <div>${renderMathHTML(zhText)}</div>
    </div>
  `;
}

function renderAttachedAppendixHTML(app, langMode) {
  if (!app || !app.key) return '';
  const title = langMode === 'zh'
    ? (app.title_zh || app.title_en || '配套附录')
    : (langMode === 'en'
      ? (app.title_en || app.title_zh || 'Appendix')
      : `${app.title_en || ''}${app.title_zh ? ' · ' + app.title_zh : ''}`);

  let bodyHtml = '';
  if (langMode === 'zh' && app.content_zh) {
    bodyHtml = renderMathHTML(app.content_zh);
  } else if (langMode === 'en' || !app.content_zh || app.content_zh === app.content_en) {
    bodyHtml = renderMathHTML(app.content_en || app.content_zh || '');
  } else {
    bodyHtml = `
      <div>${renderMathHTML(app.content_en)}</div>
      <details class="bilingual-zh-box">
        <summary style="cursor:pointer;list-style:none;font-weight:700;"><span class="bilingual-zh-label">附录中文导读（点击展开）</span></summary>
        <div style="margin-top:6px;">${renderMathHTML(app.content_zh)}</div>
      </details>
    `;
  }

  const figsHtml = renderFiguresHTML(app.figures || [], null, langMode);

  return `
    <details class="q-appendix-panel" open>
      <summary class="q-appendix-summary">
        <span>📎 配套附录：${escapeHtml(title)}</span>
        <span class="q-appendix-hint-pill">组卷时自动归置卷末附录</span>
      </summary>
      <div class="q-appendix-body">
        ${bodyHtml}
        ${figsHtml}
      </div>
    </details>
  `;
}

// ---- Single Question Card Renderer ----
function buildQuestionCardHTML(q, displayIndex) {
  const isRevealed = revealedIds.has(q.id);
  const isWrong = store.isWrong(q.id);
  const isMastered = store.isMastered(q.id);
  const isInPaper = store.isInPaper(q.id);
  const note = store.getNote(q.id);
  const langMode = cardLangOverrides.get(q.id) || bilingualMode;

  let sourceBadge = '';
  if (q.answer_source === 'ai_completed') {
    sourceBadge = `<span class="badge badge-source-ai" title="已补全/撰写完整严谨解答">✦ 已补全完整解答</span>`;
  } else if (q.answer_source === 'official_fixed') {
    sourceBadge = `<span class="badge badge-source-fixed" title="原参考答案存在笔误，已给出正确推导并附勘误说明">⚠ 已勘误原答案</span>`;
  }

  const freqBadge = q._freq > 1
    ? `<span class="badge badge-freq" title="相同考题出现在：${escapeHtml(q._appearances.join('、'))}">🔥 历年考过 ${q._freq} 次</span>`
    : '';

  const kpBadges = (q.knowledge_points || [])
    .map(kp => {
      const isActiveKp = filterState.kps.includes(kp);
      return `<span class="badge badge-kp ${isActiveKp ? 'active' : ''}" data-jump-kp="${escapeHtml(kp)}" title="${isActiveKp ? '已加入顶部筛选，点击可取消此知识点筛选' : '点击按此知识点筛选（支持叠加与顶部单独移除）'}"># ${escapeHtml(kp)}${isActiveKp ? ' ×' : ''}</span>`;
    })
    .join('');

  const sectionLabel = q.section_label ? `${q.section_label} · ` : '';

  let modeBadge = '';
  if (q.question_mode === 'theory') {
    modeBadge = `<span class="badge badge-mode-theory" title="理论推导、概念选择、读附录输出或手写 Stan 均归为理论题">理论题</span>`;
  } else if (q.question_mode === 'code') {
    modeBadge = `<span class="badge badge-mode-code" title="需编写并运行 R 脚本 / .R 文件的代码题">代码题</span>`;
  }

  const cardLangSwitch = ACTIVE_COURSE.bilingual ? `
    <div class="q-lang-mini" data-card-lang-for="${escapeHtml(q.id)}" title="切换本题中英文显示">
      <button class="${langMode === 'en' ? 'active' : ''}" data-card-lang="en" data-id="${escapeHtml(q.id)}">EN</button>
      <button class="${langMode === 'both' ? 'active' : ''}" data-card-lang="both" data-id="${escapeHtml(q.id)}">双语</button>
      <button class="${langMode === 'zh' ? 'active' : ''}" data-card-lang="zh" data-id="${escapeHtml(q.id)}">中</button>
    </div>
  ` : '';

  const stemFiguresHTML = renderFiguresHTML(q.figures, 'stem', langMode);
  const appendixHTML = renderAttachedAppendixHTML(q.appendix, langMode);
  const isNoteOpen = openNoteIds.has(q.id);
  const hasNote = Boolean(note.trim());
  const noteHasMath = hasNote && /\$[^$\n]+\$/.test(note);

  const noteBoxHTML = `
    <div class="q-note-box">
      <div class="q-note-head">
        <span>我的本题笔记（支持文字与 $...$ 公式，自动云端同步）</span>
        <button type="button" class="q-note-goto-btn" data-act="goto-my-notes" data-id="${escapeHtml(q.id)}">前往「个人笔记」汇总导出 PDF →</button>
      </div>
      <textarea data-note-id="${escapeHtml(q.id)}" placeholder="记录解题思路、易错点或公式口诀...">${escapeHtml(note)}</textarea>
      ${
        noteHasMath
          ? `<div class="pn-math-preview"><span class="pn-preview-tag">公式预览</span><div class="pn-preview-content">${renderMathHTML(note)}</div></div>`
          : ''
      }
    </div>
  `;

  const answerSectionHTML = isRevealed ? `
    <div class="q-answer-panel">
      <div class="q-answer-header">
        <span class="q-answer-title">参考答案与完整解析${ACTIVE_COURSE.bilingual ? ' / Solution' : ''}</span>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          ${cardLangSwitch}
          ${sourceBadge}
          <button class="btn btn-sm btn-wrong ${isWrong ? 'active' : ''}" data-act="wrong" data-id="${escapeHtml(q.id)}">
            ${isWrong ? '★ 已在错题库' : '☆ 觉得较难？加入错题库'}
          </button>
        </div>
      </div>
      <div class="q-answer-body">${renderBilingualTextHTML(q.answer, q.answer_zh, langMode, '中文解析')}</div>
      ${renderFiguresHTML(q.figures, 'answer', langMode)}
      ${q.answer_note ? `<div class="q-answer-note">${renderMathHTML(q.answer_note)}</div>` : ''}
      ${noteBoxHTML}
    </div>
  ` : (isNoteOpen ? `<div class="q-standalone-note-wrap">${noteBoxHTML}</div>` : '');

  return `
    <article class="q-card ${isWrong ? 'is-wrong' : ''} ${isMastered ? 'is-mastered' : ''}" data-qid="${escapeHtml(q.id)}">
      <div class="q-card-header">
        <div class="q-meta-badges">
          <span class="badge badge-paper">${escapeHtml(formatPaperBadge(q))}</span>
          <span class="badge badge-type">${escapeHtml(sectionLabel)}${escapeHtml(q.question_type)} · 第${q.question_number}题</span>
          ${modeBadge}
          ${q.score ? `<span class="badge badge-score">${q.score} 分</span>` : ''}
          ${freqBadge}
          ${kpBadges}
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
          ${cardLangSwitch}
          <span style="font-size:12px;color:var(--text-muted);">#${displayIndex}</span>
        </div>
      </div>

      <div class="q-stem">${renderBilingualTextHTML(q.stem, q.stem_zh, langMode, '题目中文翻译')}</div>
      ${stemFiguresHTML}
      ${appendixHTML}

      <div class="q-actions-bar">
        <button class="btn btn-answer-reveal ${isRevealed ? 'open' : ''}" data-act="reveal" data-id="${escapeHtml(q.id)}">
          ${isRevealed ? '▲ 隐藏参考答案' : '点击查看答案'}
        </button>

        <div class="q-actions-right">
          <button class="btn btn-sm btn-note ${hasNote || isNoteOpen ? 'active' : ''}" data-act="toggle-note" data-id="${escapeHtml(q.id)}" title="为本题书写文字笔记并自动汇总到「个人笔记」">
            ${hasNote ? '个人笔记（已记）' : '个人笔记'}
          </button>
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

  const statusLabelMap = {
    UNMARKED: '仅看未标记',
    MASTERED: '仅看已掌握',
    WRONG: '仅看错题库',
    AI_COMPLETED: 'AI 补全解答',
    OFFICIAL_FIXED: '已勘误原答案'
  };
  const activeChips = [];
  if (filterState.type !== 'ALL') {
    activeChips.push({ kind: 'type', label: `题型：${filterState.type}`, tone: 'type' });
  }
  if (filterState.mode === 'theory') {
    activeChips.push({ kind: 'mode', label: '题类：理论题', tone: 'mode' });
  } else if (filterState.mode === 'code') {
    activeChips.push({ kind: 'mode', label: '题类：代码题', tone: 'mode' });
  }
  if (filterState.paper !== 'ALL') {
    activeChips.push({ kind: 'paper', label: `试卷：${formatActivePaperFilterLabel(filterState.paper)}`, tone: 'paper' });
  }
  if (filterState.chapter !== 'ALL') {
    activeChips.push({ kind: 'chapter', label: `章节：${filterState.chapter}`, tone: 'chapter' });
  }
  filterState.kps.forEach(kp => {
    activeChips.push({ kind: 'kp', value: kp, label: `# ${kp}`, tone: 'kp' });
  });
  if (filterState.status !== 'ALL') {
    activeChips.push({ kind: 'status', label: `状态：${statusLabelMap[filterState.status] || filterState.status}`, tone: 'status' });
  }
  if (filterState.search.trim()) {
    activeChips.push({ kind: 'search', label: `搜索：${filterState.search.trim()}`, tone: 'search' });
  }

  const pillsHtml = activeChips
    .map(c => `
      <button type="button" class="active-filter-chip tone-${c.tone}" data-remove-filter="${c.kind}" data-remove-val="${escapeHtml(c.value || '')}" title="点击单独移除此筛选条件">
        <span class="afc-label">${escapeHtml(c.label)}</span>
        <span class="afc-x" aria-label="移除">×</span>
      </button>
    `)
    .join('')
    + (activeChips.length >= 2
      ? `<button type="button" class="active-filter-clear-all" data-remove-filter="all">清空筛选</button>`
      : '');
  document.getElementById('active-filter-pills').innerHTML = pillsHtml;

  const mBadge = document.getElementById('mobile-filter-badge');
  const mApplyBtn = document.getElementById('btn-apply-mobile-filter');
  if (mBadge) {
    if (activeChips.length > 0) {
      mBadge.textContent = `(${activeChips.length})`;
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

// ---- Render Knowledge Map & Campus Leaderboards ----
async function loadStudyLeaderboard(force = false) {
  if (studyLeaderboardLoading) return;
  if (studyLeaderboard !== null && !force) return;
  studyLeaderboardLoading = true;
  if (activeTab === 'knowledge' && knowledgeSubTab === 'study-rank') {
    renderKnowledgeSection();
  }
  updateUserCenterUI();
  try {
    if (force && pendingStudySeconds >= 5) {
      await flushStudyTime({ keepalive: false, minSeconds: 5 });
    }
    studyLeaderboard = await fetchStudyLeaderboard(ACTIVE_COURSE.course_id, 100, studyLeaderboardSort);
  } catch (err) {
    console.warn('Failed to load study leaderboard:', err);
    studyLeaderboard = [];
    showToast('刷题排行榜加载失败，请稍后重试');
  } finally {
    studyLeaderboardLoading = false;
    updateUserCenterUI();
    if (activeTab === 'knowledge' && knowledgeSubTab === 'study-rank') {
      renderKnowledgeSection();
    }
  }
}

function renderStudyLeaderboard(lbPanel) {
  const isDuration = studyLeaderboardSort === 'duration';
  const sortSwitchHtml = `
    <div class="rank-mode-bar">
      <div class="segmented" id="study-rank-sort-switch">
        <button type="button" class="${!isDuration ? 'active' : ''}" data-rank-sort="progress">按刷题进度排行</button>
        <button type="button" class="${isDuration ? 'active' : ''}" data-rank-sort="duration">按在线时长排行</button>
      </div>
      <span class="rank-mode-hint">
        <strong>${escapeHtml(ACTIVE_COURSE.name)}</strong>独立榜单 ·
        ${isDuration
          ? '仅统计本课程的累计有效在线学习时长（各题库独立互不相通）'
          : '仅统计本课程的已完成（已掌握）题数（各题库独立互不相通）'}
        · 仅显示昵称，绝不展示邮箱
      </span>
    </div>
  `;

  if (studyLeaderboard === null || studyLeaderboardLoading) {
    lbPanel.innerHTML = `
      ${sortSwitchHtml}
      <div class="empty-state">
        <div class="spinner"></div>
        <h3>正在同步全校实时${isDuration ? '在线学习时长' : '刷题进度'}排行榜...</h3>
      </div>
    `;
    if (studyLeaderboard === null && !studyLeaderboardLoading) loadStudyLeaderboard(false);
    return;
  }

  const rows = Array.isArray(studyLeaderboard) ? studyLeaderboard : [];
  const totalQ = Math.max(
    ALL_QUESTIONS.length,
    rows.reduce((mx, r) => Math.max(mx, Number(r.total_questions) || 0), 0)
  );

  if (!rows.length) {
    lbPanel.innerHTML = `
      ${sortSwitchHtml}
      <div class="empty-state">
        <h3>当前课程排行榜暂无记录</h3>
        <p>快去「真题练习」开始刷题，即可立即登上实时进度榜与在线时长榜。</p>
      </div>
    `;
    return;
  }

  const meIndex = rows.findIndex(r => r.is_me);
  const meRow = meIndex >= 0 ? rows[meIndex] : null;
  const meMastered = meRow ? Number(meRow.mastered_count) || 0 : ALL_QUESTIONS.filter(q => store.isMastered(q.id)).length;
  const meSeconds = Math.max(Number(meRow?.study_seconds) || 0, getLiveMyStudySeconds());
  const meRankInfo = getMasteryRank(meMastered, totalQ);
  const meNick = meRow ? meRow.nickname : (currentUserProfile.nickname || '小七仔');

  let gapText = '';
  if (meRow) {
    if (isDuration) {
      if (meRow.rank === 1 && meSeconds > 0) {
        gapText = '当前位列全校在线学习时长第 1 名，坚持就是胜利！';
      } else if (meIndex > 0) {
        const above = rows[meIndex - 1];
        const diffSec = Math.max(1, (Number(above.study_seconds) || 0) - meSeconds);
        gapText = `距上一名（第 ${above.rank} 名）还差 ${formatStudyDuration(diffSec)}`;
      } else {
        gapText = '保持页面打开认真刷题，时长将自动累计同步！';
      }
    } else {
      if (meRow.rank === 1 && meMastered > 0) {
        gapText = '当前位列本课程第 1 名，继续保持领先！';
      } else if (meIndex > 0) {
        const above = rows[meIndex - 1];
        const diff = Math.max(1, (Number(above.mastered_count) || 0) - meMastered + (Number(above.mastered_count) === meMastered ? 1 : 0));
        gapText = `距上一名（第 ${above.rank} 名）还差 ${diff} 题`;
      } else {
        gapText = '快去标记掌握第一道真题，冲刺榜首！';
      }
    }
  }
  const tierGapText = meRankInfo.isMax
    ? '已解锁终极境界「大道至简」'
    : `再掌握 ${meRankInfo.remainingToNext} 题晋升「${meRankInfo.nextRank.title}」`;

  const meIsAdmin = meRow ? Boolean(meRow.is_admin) : Boolean(currentUserProfile.is_admin);
  const myBannerHtml = `
    <div class="rank-my-banner ${meIsAdmin ? 'is-admin' : ''}">
      <div class="rank-my-left">
        <div class="rank-my-avatar">${escapeHtml(getAvatarInitial(meNick))}</div>
        <div class="rank-my-info">
          <div class="rank-my-title-row">
            <span class="rank-my-label">${isDuration ? '我的在线时长排名' : '我的刷题进度排名'}</span>
            <strong class="rank-my-pos">${meRow ? `第 ${meRow.rank} 名` : '暂未上榜'}</strong>
            <span class="rank-my-total">/ 共 ${rows.length} 位同学</span>
          </div>
          <div class="rank-my-user-row">
            <span class="rank-my-nick">${escapeHtml(meNick)}</span>
            ${renderAdminBadgeHTML(meIsAdmin)}
            <span class="rank-pill rank-${meRankInfo.rank.tone}">${escapeHtml(meRankInfo.rank.code)} ${escapeHtml(meRankInfo.rank.title)}</span>
            ${isDuration
              ? `<span class="rank-my-count">累计在线 <strong>${escapeHtml(formatStudyDuration(meSeconds))}</strong> · 已掌握 ${meMastered} 题</span>`
              : `<span class="rank-my-count">已完成 ${meMastered} / ${totalQ} 题（${escapeHtml(meRankInfo.pctDisplay)}）· 在线 ${escapeHtml(formatStudyDuration(meSeconds, { compact: true }))}</span>`
            }
          </div>
          <div class="rank-my-sub">${escapeHtml(gapText)} · ${escapeHtml(tierGapText)}</div>
        </div>
      </div>
      <div class="rank-my-actions">
        <button type="button" class="btn btn-sm btn-primary" data-open-user-center="1">修改昵称 / 境界图鉴</button>
      </div>
    </div>
  `;

  // Top-3 typographic podium (strictly zero emojis, zero emails)
  const top3 = rows.slice(0, 3);
  const podiumOrder = top3.length === 3 ? [top3[1], top3[0], top3[2]] : top3;
  const podiumHtml = top3.length >= 2 ? `
    <div class="rank-podium">
      ${podiumOrder.map(row => {
        const mCnt = Number(row.mastered_count) || 0;
        const sSec = row.is_me ? Math.max(Number(row.study_seconds) || 0, getLiveMyStudySeconds()) : (Number(row.study_seconds) || 0);
        const rInfo = getMasteryRank(mCnt, totalQ);
        const topCls = row.rank === 1 ? 'top1' : (row.rank === 2 ? 'top2' : 'top3');
        const label = row.rank === 1 ? 'TOP 1 · 榜首' : (row.rank === 2 ? 'TOP 2 · 榜眼' : 'TOP 3 · 探花');
        return `
          <div class="rank-podium-card ${topCls} ${row.is_me ? 'is-me' : ''} ${row.is_admin ? 'is-admin' : ''}">
            <div class="rank-podium-badge">${label}</div>
            <div class="rank-podium-avatar">${escapeHtml(getAvatarInitial(row.nickname))}</div>
            <div class="rank-podium-name">
              <span>${escapeHtml(row.nickname)}</span>
              ${renderAdminBadgeHTML(row.is_admin)}
              ${row.is_me ? '<span class="rank-me-pill">我</span>' : ''}
            </div>
            <span class="rank-pill rank-${rInfo.rank.tone}">${escapeHtml(rInfo.rank.code)} ${escapeHtml(rInfo.rank.title)}</span>
            ${isDuration
              ? `<div class="rank-podium-score"><strong>${escapeHtml(formatStudyDuration(sSec))}</strong></div>
                 <div class="rank-podium-sub">已掌握 ${mCnt} / ${totalQ} 题（${escapeHtml(rInfo.pctDisplay)}）</div>`
              : `<div class="rank-podium-score"><strong>${mCnt}</strong><span> / ${totalQ} 题（${escapeHtml(rInfo.pctDisplay)}）</span></div>
                 <div class="rank-podium-sub">累计在线 ${escapeHtml(formatStudyDuration(sSec, { compact: true }))}</div>`
            }
          </div>
        `;
      }).join('')}
    </div>
  ` : '';

  const maxCount = Math.max(1, Number(rows[0]?.mastered_count) || 1);
  const maxSeconds = Math.max(
    60,
    ...rows.map(r => (r.is_me ? Math.max(Number(r.study_seconds) || 0, getLiveMyStudySeconds()) : (Number(r.study_seconds) || 0)))
  );

  const tableRowsHtml = rows.map(row => {
    const mCnt = Number(row.mastered_count) || 0;
    const sSec = row.is_me ? Math.max(Number(row.study_seconds) || 0, getLiveMyStudySeconds()) : (Number(row.study_seconds) || 0);
    const rInfo = getMasteryRank(mCnt, totalQ);
    const barW = isDuration
      ? (sSec > 0 ? Math.max(3, Math.min(100, (sSec / maxSeconds) * 100)) : 0)
      : (totalQ > 0 ? Math.min(100, (mCnt / totalQ) * 100) : Math.min(100, (mCnt / maxCount) * 100));
    const fillClass = isDuration ? 'rank-fill-duration' : `rank-fill-${rInfo.rank.tone}`;
    const rankBadgeCls = row.rank === 1 ? 'top1' : (row.rank === 2 ? 'top2' : (row.rank === 3 ? 'top3' : ''));
    return `
      <div class="rank-row ${row.is_me ? 'is-me' : ''} ${row.is_admin ? 'is-admin' : ''}">
        <div class="rank-col-pos">
          <span class="rank-badge ${rankBadgeCls}">${row.rank <= 3 ? `TOP ${row.rank}` : `#${row.rank}`}</span>
        </div>
        <div class="rank-col-user">
          <span class="rank-row-avatar ${row.is_admin ? 'is-admin' : ''}">${escapeHtml(getAvatarInitial(row.nickname))}</span>
          <div class="rank-user-meta">
            <div class="rank-user-name-line">
              <span class="rank-user-nick">${escapeHtml(row.nickname)}</span>
              ${renderAdminBadgeHTML(row.is_admin)}
              ${row.is_me ? '<span class="rank-me-pill">我</span>' : ''}
            </div>
            <span class="rank-pill rank-pill-sm rank-${rInfo.rank.tone}">${escapeHtml(rInfo.rank.code)} ${escapeHtml(rInfo.rank.title)}</span>
          </div>
        </div>
        <div class="rank-col-progress">
          <div class="rank-progress-nums">
            ${isDuration
              ? `<strong>${escapeHtml(formatStudyDuration(sSec))}</strong><span>已掌握 ${mCnt} 题 (${escapeHtml(rInfo.pctDisplay)})</span>`
              : `<strong>${mCnt} 题 (${escapeHtml(rInfo.pctDisplay)})</strong><span>在线 ${escapeHtml(formatStudyDuration(sSec, { compact: true }))}</span>`
            }
          </div>
          <div class="rank-bar-track">
            <div class="rank-bar-fill ${fillClass}" style="width:${barW.toFixed(1)}%"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  lbPanel.innerHTML = `
    ${sortSwitchHtml}
    ${myBannerHtml}
    ${podiumHtml}
    <div class="rank-table-card">
      <div class="rank-table-head">
        <span>排名</span>
        <span>同学昵称 &amp; 刷题境界</span>
        <span>${isDuration ? '累计在线学习时长' : `已完成进度（共 ${totalQ} 题）`}</span>
      </div>
      <div class="rank-table-body">
        ${tableRowsHtml}
      </div>
    </div>
  `;
}

async function loadCampusTopWrong(force = false) {
  if (campusTopWrongLoading) return;
  if (campusTopWrong !== null && !force) return;
  campusTopWrongLoading = true;
  renderKnowledgeSection();
  try {
    campusTopWrong = await fetchTopWrongQuestions(
      20,
      ACTIVE_COURSE.course_id,
      Boolean(ACTIVE_COURSE.requires_password)
    );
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
  const mindMapRoot = document.getElementById('kp-mindmap-root');
  const mapGrid = document.getElementById('kp-dashboard-grid');
  const mapModeSwitch = document.getElementById('kp-map-mode-switch');
  const lbPanel = document.getElementById('campus-leaderboard-panel');
  const refreshBtn = document.getElementById('btn-refresh-top-wrong');
  const addTopBtn = document.getElementById('btn-top-to-paper');

  document.querySelectorAll('#knowledge-subtab-switch button').forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === knowledgeSubTab);
  });

  if (knowledgeSubTab === 'map') {
    lbPanel.classList.add('hidden');
    refreshBtn.classList.add('hidden');
    addTopBtn.classList.add('hidden');
    mapModeSwitch?.classList.remove('hidden');
    document.querySelectorAll('#kp-map-mode-switch [data-map-view]').forEach(b => {
      b.classList.toggle('active', b.dataset.mapView === kpMapViewMode);
    });

    if (kpMapViewMode === 'mindmap') {
      mindMapRoot?.classList.remove('hidden');
      mapGrid.classList.add('hidden');
      renderKnowledgeMindMap(mindMapRoot, {
        course: ACTIVE_COURSE,
        chapterTree: CHAPTER_KP_TREE,
        allQuestions: ALL_QUESTIONS,
        store,
        smartSelectedKPs,
        summarySections: getActiveCourseNotesBundle()?.sections || [],
        state: mindMapState,
        buildQuestionCardHTML
      });
    } else {
      mindMapRoot?.classList.add('hidden');
      mapGrid.classList.remove('hidden');
      renderKnowledgeDashboard();
    }
    return;
  }

  mindMapRoot?.classList.add('hidden');
  mapGrid.classList.add('hidden');
  mapModeSwitch?.classList.add('hidden');
  lbPanel.classList.remove('hidden');
  refreshBtn.classList.toggle('hidden', knowledgeSubTab !== 'top-wrong' && knowledgeSubTab !== 'study-rank');

  if (knowledgeSubTab === 'study-rank') {
    addTopBtn.classList.add('hidden');
    renderStudyLeaderboard(lbPanel);
    return;
  }

  if (knowledgeSubTab === 'top-wrong') {
    if (campusTopWrong === null || campusTopWrongLoading) {
      addTopBtn.classList.add('hidden');
      lbPanel.innerHTML = `
        <div class="empty-state">
          <div class="spinner"></div>
          <h3>正在汇总本课程匿名高频错题榜...</h3>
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
          <h3>本课程高频错题榜虚位以待</h3>
          <p>该榜单完全匿名统计同学们在「真题练习」中标为「☆ 加入错题库」的 Top 20 难题（绝不显示任何个人信息）。<br>快去刷题标记难题，或先查看知识点图谱进行专项练习！</p>
        </div>
      `;
      return;
    }

    const maxCnt = Math.max(1, validRows[0].wrong_count);
    lbPanel.innerHTML = `
      <div class="leaderboard-intro">
        <span><strong>${escapeHtml(ACTIVE_COURSE.name)} · 匿名高频错题榜 Top ${validRows.length}</strong> · 实时汇总同学们最常加入错题库的难题，考前冲刺优先攻克</span>
        <span style="font-size:12px;color:var(--text-muted);">仅聚合匿名人数，严格保护个人隐私</span>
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
    if (!topFreq.length) {
      lbPanel.innerHTML = `
        <div class="empty-state">
          <div style="font-size:40px;">📈</div>
          <h3>当前课程暂无完全重复的原题</h3>
          <p>本课程每套试卷与 Tutorial 题目均为独立命题，建议前往「🎯 知识点考频图谱」查看各章节高频考点分布。</p>
        </div>
      `;
      return;
    }
    const maxFreq = Math.max(1, topFreq[0]?._freq || 1);
    lbPanel.innerHTML = `
      <div class="leaderboard-intro">
        <span><strong>历年真题重复考频 Top ${topFreq.length}</strong> · 统计共 ${ALL_PAPERS.length} 套试卷中反复出现的原题，必背必拿分</span>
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
        <h3>当前课程错题库空空如也</h3>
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
function renderBuilderCourseControls() {
  const isEn = ACTIVE_COURSE.exam_language === 'en';
  const order = getEffectiveCourseTypeOrder();
  const defaults = ACTIVE_COURSE.default_type_quotas || {};

  const p1 = document.getElementById('btn-preset-2023a');
  const p2 = document.getElementById('btn-preset-recent');
  const qHint = document.getElementById('smart-quota-hint');
  const recentLabel = document.getElementById('smart-prefer-recent-label');
  const grid = document.getElementById('type-quota-grid');

  if (isEn) {
    if (p1) p1.textContent = '仿 2024 期末标准 4 题卷（100分）';
    if (p2) p2.textContent = '仅从历年期末真题抽卷';
    if (qHint) qHint.textContent = '各题型抽取题数（默认仿 2024 期末卷：4 道综合大题 = 100 分，附录自动归置卷末）：';
    if (recentLabel) recentLabel.textContent = '优先历年期末真题（次选 Tutorial）';
    if (grid) grid.classList.add('wide-labels');
  } else {
    if (p1) p1.textContent = '仿 2023A 标准100分卷';
    if (p2) p2.textContent = '近5年高频重点卷';
    if (qHint) qHint.textContent = '各题型抽取题数（默认复刻 2023A：3 / 5 / 2 / 2 / 2 = 100分）：';
    if (recentLabel) recentLabel.textContent = '优先近 5 年真题（2020–2024）';
    if (grid) grid.classList.remove('wide-labels');
  }

  if (grid) {
    grid.innerHTML = order.map(typeName => {
      const shortLabel = isEn
        ? stripChineseParenthetical(typeName)
        : typeName.replace(/题$/, '');
      const val = defaults[typeName] ?? 1;
      return `
        <div class="quota-cell">
          <span title="${escapeHtml(typeName)}">${escapeHtml(shortLabel)}</span>
          <input type="number" min="0" max="20" data-quota-type="${escapeHtml(typeName)}" value="${val}">
        </div>
      `;
    }).join('');
  }
}

function syncBuilderConfigInputs() {
  const cfg = store.getPaperConfig();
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
  const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  const sections = groupPaperSections(basketItems, QUESTION_BY_ID, getEffectiveCourseTypeOrder());
  const totalScore = basketItems.reduce((s, it) => s + (Number(it.score) || 0), 0);
  const scorePill = document.getElementById('builder-total-score');
  scorePill.textContent = `共 ${basketItems.length} 题 · 总分 ${totalScore} 分`;
  scorePill.classList.toggle('warn', totalScore !== 100 && basketItems.length > 0);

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
            <div class="basket-item-meta">${escapeHtml(it.question.paper_id)}${it.question.appendix ? ' · 📎含卷末附录' : ''} · ${(it.question.knowledge_points || [])[0] || ''}</div>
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

  const saved = store.getSavedPapers();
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

  const previewContainer = document.getElementById('a4-preview-container');
  previewContainer.style.height = 'auto';
  previewContainer.style.transform = 'none';
  previewContainer.style.marginLeft = '0';
  renderPaginatedExam(previewContainer, getEffectiveExamConfig(), sections, previewMode === 'answer');
  requestAnimationFrame(() => applyPreviewScale());
}

// ---- Smart Paper Generation Algorithm (Adapts to PDE 2023A OR Bayesian 2024 Scan 4-Question 100pt!) ----
function readCurrentTypeQuotas() {
  const quotas = {};
  document.querySelectorAll('#type-quota-grid input[data-quota-type]').forEach(inp => {
    quotas[inp.dataset.quotaType] = Number(inp.value) || 0;
  });
  return quotas;
}

function runSmartGenerate({ preferWrong = false, preferRecent = true, onlyExams = false, kps = null, quotas = null } = {}) {
  const selectedKPs = kps !== null ? kps : smartSelectedKPs;
  const typeQuotas = quotas || readCurrentTypeQuotas();
  const isEn = ACTIVE_COURSE.exam_language === 'en';

  const defaultScoreMap = {
    '简答题': 3, '解答题': 6, '计算题': 10, '证明题': 10, '综合题': 10,
    'True / False (判断题)': 16,
    'Multiple Choice & Short Answer (选择与简答)': 2,
    'Posterior & Prior Derivation (后验与先验推导)': 24,
    'MCMC & Sampling (MCMC与采样算法)': 25,
    'Hierarchical Models & Stan (层次模型与Stan建模)': 25,
    'PPC & Applied Analysis (后验预测检验与案例分析)': 26
  };

  const picked = [];
  const usedNormKeys = new Set();
  const usedKPsCount = new Map();

  for (const [typeName, count] of Object.entries(typeQuotas)) {
    if (count <= 0) continue;
    let pool = ALL_QUESTIONS.filter(q => q.question_type === typeName);
    if (onlyExams) {
      const examOnly = pool.filter(q => getPaperCategory(q) === 'exam');
      if (examOnly.length >= count) pool = examOnly;
    }

    const scored = pool.map(q => {
      const kpMatch = selectedKPs.size > 0
        ? (q.knowledge_points || []).some(k => selectedKPs.has(k))
        : true;
      const isExam = getPaperCategory(q) === 'exam';
      let weight = Math.random() * 10;
      if (selectedKPs.size > 0 && kpMatch) weight += 100;
      if (preferWrong && store.isWrong(q.id)) weight += 60;
      if (isEn) {
        if (preferRecent && isExam) weight += 45;
      } else {
        if (preferRecent && q.year >= 2020) weight += 25;
      }
      return { q, weight };
    });

    scored.sort((a, b) => b.weight - a.weight);

    let added = 0;
    for (const cand of scored) {
      if (added >= count) break;
      if (usedNormKeys.has(cand.q._normKey)) continue;
      const primaryKp = (cand.q.knowledge_points || [])[0] || '';
      if (selectedKPs.size === 0 && (usedKPsCount.get(primaryKp) || 0) >= 2 && scored.length > count * 2) {
        continue;
      }
      usedNormKeys.add(cand.q._normKey);
      usedKPsCount.set(primaryKp, (usedKPsCount.get(primaryKp) || 0) + 1);

      let sc = isEn ? (Number(cand.q.score) || defaultScoreMap[typeName] || 25) : (defaultScoreMap[typeName] || 10);
      if (!isEn && typeName === '综合题' && count === 2 && added === 1 && typeQuotas['简答题'] === 3 && typeQuotas['解答题'] === 5 && typeQuotas['计算题'] === 2 && typeQuotas['证明题'] === 2) {
        sc = 11;
      }
      picked.push({ id: cand.q.id, score: sc, typeName });
      added++;
    }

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

  // For Bayesian 4-question standard exam matching 2024 scan, normalize 4-question sum cleanly to 100 if user picked 4 big questions
  if (
    isEn &&
    picked.length === 4 &&
    picked.every(p => p.typeName !== 'True / False (判断题)' && p.typeName !== 'Multiple Choice & Short Answer (选择与简答)')
  ) {
    const scanScores = [22, 26, 24, 28];
    picked.forEach((p, idx) => { p.score = scanScores[idx]; });
  }

  if (!picked.length) {
    showToast('当前配比未抽取到题目，请调整题数。');
    return;
  }

  store.setPaperItems(picked);
  renderBuilderBasketAndPreview();
  const total = picked.reduce((a, b) => a + b.score, 0);
  showToast(`已生成 ${picked.length} 道题（总分 ${total} 分），请在右侧确认排版与卷末附录后导出 PDF！`);
}

// ---- PDF & XeLaTeX Export Engine ----
async function exportExamPDF(showAnswers) {
  if (isExportingPdf) {
    showToast('正在生成上一份 PDF，请稍候...');
    return;
  }

  const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  const sections = groupPaperSections(basketItems, QUESTION_BY_ID, getEffectiveCourseTypeOrder());
  if (!sections.length) {
    showToast('当前组卷篮为空，请先选择或一键生成试题！');
    return;
  }

  const effConfig = getEffectiveExamConfig();
  const baseName = (effConfig.title || `${ACTIVE_COURSE.name}模拟试卷`).replace(/[\\/:*?"<>|]/g, '_');
  const fileSuffix = showAnswers ? '_蓝字参考答案' : '_空白试卷';
  const targetFilename = `${baseName}${fileSuffix}.pdf`;

  const btnBlank = document.getElementById('btn-export-exam-pdf');
  const btnAnswer = document.getElementById('btn-export-answer-pdf');
  const activeBtn = showAnswers ? btnAnswer : btnBlank;
  const origBlankText = btnBlank?.textContent || '导出空白试卷 PDF';
  const origAnswerText = btnAnswer?.textContent || '导出带答案 PDF（蓝字）';

  isExportingPdf = true;
  if (btnBlank) btnBlank.disabled = true;
  if (btnAnswer) btnAnswer.disabled = true;

  try {
    if (localLatexAvailable) {
      if (activeBtn) activeBtn.textContent = '正在 XeLaTeX 编译 PDF...';
      showToast(`正在调用本地 XeLaTeX 后台编译${showAnswers ? '蓝字答案' : '空白试卷'} PDF...`, 3500);
      try {
        const tex = generateXeLaTeX(effConfig, sections, showAnswers);
        const res = await fetch(`${LOCAL_LATEX_URL}/compile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tex, filename: targetFilename })
        });
        if (!res.ok) {
          showToast('XeLaTeX 编译出错，自动切换为浏览器直接生成 PDF。');
        } else {
          const blob = await res.blob();
          downloadBlob(blob, targetFilename);
          showToast(`XeLaTeX 编译成功，已直接下载：${targetFilename}`);
          return;
        }
      } catch (e) {
        console.warn('Local XeLaTeX request failed, falling back to direct browser PDF:', e);
      }
    }

    if (activeBtn) activeBtn.textContent = '正在生成 PDF...';
    showToast(`正在生成高清 A4 ${showAnswers ? '蓝字答案' : '空白试卷'} PDF，即将自动下载...`, 2600);

    const { blob, pageCount } = await generateDirectExamPdfBlob(effConfig, sections, showAnswers, {
      onProgress(curr, total) {
        if (activeBtn) {
          activeBtn.textContent = `正在生成 PDF (${curr}/${total} 页)...`;
        }
      }
    });

    downloadBlob(blob, targetFilename);
    showToast(`已直接下载（共 ${pageCount} 页）：${targetFilename}`, 3800);
  } catch (err) {
    console.error('Direct PDF generation failed:', err);
    showToast(`PDF 生成失败：${err?.message || '请稍后重试或使用 XeLaTeX 源码导出'}`, 4500);
  } finally {
    isExportingPdf = false;
    if (btnBlank) {
      btnBlank.disabled = false;
      btnBlank.textContent = origBlankText;
    }
    if (btnAnswer) {
      btnAnswer.disabled = false;
      btnAnswer.textContent = origAnswerText;
    }
  }
}

async function exportPersonalNotesPDF() {
  if (isExportingPersonalPdf) {
    showToast('正在生成专属笔记 PDF，请稍候...');
    return;
  }

  const kw = (personalNotesState.search || '').trim().toLowerCase();
  const notedAll = getCourseNotedQuestions(ALL_QUESTIONS, store).filter(q => {
    if (personalNotesState.chapter !== 'ALL' && (q.chapter || '其他专题') !== personalNotesState.chapter) return false;
    if (!kw) return true;
    const blob = [store.getNote(q.id), q.stem, q.stem_zh, q.paper_id, q.chapter, q.question_type, ...(q.knowledge_points || [])]
      .join(' ')
      .toLowerCase();
    return blob.includes(kw);
  });

  const selectedQs = notedAll.filter(q => !personalNotesState.deselectedIds.has(q.id));
  if (!selectedQs.length) {
    showToast('请至少勾选一道含笔记的题目再导出 PDF');
    return;
  }

  const courseId = ACTIVE_COURSE?.course_id || 'pde';
  const courseName = ACTIVE_COURSE?.name || '数学物理方程';
  const title =
    (personalNotesState.customTitleByCourse[courseId] || '').trim() ||
    `《${courseName}》个人专属笔记`;
  const layout = personalNotesState.layout === 'notes_only' ? 'notes_only' : 'question_then_note';
  const includeAnswer = layout === 'question_then_note' && Boolean(personalNotesState.includeAnswer);

  const entries = selectedQs.map(q => ({
    question: q,
    note: store.getNote(q.id),
    sourceLabel: `${formatPaperBadge(q)} · ${q.question_type || '题'} 第${q.question_number}题`
  }));

  const safeBase = title.replace(/[\\/:*?"<>|]/g, '_');
  const suffix = layout === 'notes_only' ? '_仅笔记版' : (includeAnswer ? '_题上记下含答案版' : '_题上记下版');
  const filename = `${safeBase}${suffix}.pdf`;

  const btn = document.getElementById('btn-export-personal-pdf');
  const origText = btn?.textContent || '导出专属笔记 PDF';

  isExportingPersonalPdf = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '正在生成专属笔记 PDF...';
  }
  showToast(`正在生成高清 A4 专属笔记 PDF（共 ${entries.length} 题），即将自动下载...`, 2600);

  try {
    const { blob, pageCount } = await generatePersonalNotesPdfBlob({
      title,
      courseName,
      layout,
      includeAnswer,
      entries,
      onProgress(curr, total) {
        if (btn) btn.textContent = `正在生成笔记 PDF (${curr}/${total} 页)...`;
      }
    });
    downloadBlob(blob, filename);
    showToast(`已直接下载专属笔记（共 ${pageCount} 页）：${filename}`, 3800);
  } catch (err) {
    console.error('Personal notes PDF export failed:', err);
    showToast(`专属笔记 PDF 生成失败：${err?.message || '请稍后重试'}`, 4200);
  } finally {
    isExportingPersonalPdf = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

function downloadTexSource(showAnswers) {
  const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  const sections = groupPaperSections(basketItems, QUESTION_BY_ID, getEffectiveCourseTypeOrder());
  if (!sections.length) {
    showToast('当前组卷篮为空！');
    return;
  }
  const effConfig = getEffectiveExamConfig();
  const tex = generateXeLaTeX(effConfig, sections, showAnswers);
  const baseName = (effConfig.title || `${ACTIVE_COURSE.name}模拟试卷`).replace(/[\\/:*?"<>|]/g, '_');
  const suffix = showAnswers ? '_蓝字参考答案' : '_空白试卷';
  const blob = new Blob([tex], { type: 'application/x-tex;charset=utf-8' });
  downloadBlob(blob, `${baseName}${suffix}.tex`);
  showToast(`已下载 XeLaTeX 源码：${baseName}${suffix}.tex`);
}

function openInOverleaf(showAnswers) {
  const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  const sections = groupPaperSections(basketItems, QUESTION_BY_ID, getEffectiveCourseTypeOrder());
  if (!sections.length) {
    showToast('当前组卷篮为空！');
    return;
  }
  const effConfig = getEffectiveExamConfig();
  const tex = generateXeLaTeX(effConfig, sections, showAnswers);
  const baseName = (effConfig.title || `${ACTIVE_COURSE.name}模拟试卷`).replace(/[\\/:*?"<>|]/g, '_');
  const suffix = showAnswers ? '_蓝字答案' : '_空白卷';
  document.getElementById('overleaf-snip').value = encodeURIComponent(tex);
  document.getElementById('overleaf-name').value = `${baseName}${suffix}.tex`;
  document.getElementById('overleaf-form').submit();
  showToast('正在跳转到 Overleaf，请在左上角 Menu 将编译器设为 XeLaTeX 后编译！', 4000);
}

// ---- Shared Exam Papers Library & Share-on-Download Flow (共享试卷库) ----
function getCurrentPaperCompositionKey(items, title) {
  const sig = (items || []).map(it => `${it.id}:${Number(it.score) || 0}`).join(',');
  return `${ACTIVE_COURSE?.course_id || 'pde'}|${String(title || '').trim()}|${sig}`;
}

function updateShareToggleUI() {
  const btn = document.getElementById('btn-toggle-share-paper');
  const label = document.getElementById('share-toggle-label');
  if (btn) btn.classList.toggle('active', Boolean(shareOnDownloadEnabled));
  if (label) {
    label.textContent = shareOnDownloadEnabled
      ? '共享本卷：开启（下载时提醒）'
      : '共享本卷：关闭（仅自用）';
  }
}

function updateSharedPapersBadge() {
  const badge = document.getElementById('badge-shared-papers');
  if (!badge) return;
  badge.textContent = Array.isArray(sharedPapers) ? String(sharedPapers.length) : '0';
}

async function loadSharedPapers(force = false) {
  if (sharedPapersLoading) return;
  if (sharedPapers !== null && !force) return;
  sharedPapersLoading = true;
  if (activeTab === 'builder' && builderSubTab === 'shared') {
    renderSharedPapersLibrary();
  }
  try {
    sharedPapers = await fetchSharedPapers(ACTIVE_COURSE.course_id, sharedPapersSort, 100);
  } catch (err) {
    console.warn('Failed to load shared papers:', err);
    sharedPapers = [];
    if (activeTab === 'builder' && builderSubTab === 'shared') {
      showToast('共享试卷库加载失败，请稍后重试');
    }
  } finally {
    sharedPapersLoading = false;
    updateSharedPapersBadge();
    if (activeTab === 'builder' && builderSubTab === 'shared') {
      renderSharedPapersLibrary();
    }
  }
}

function renderBuilderSubView() {
  const composePane = document.getElementById('builder-compose-pane');
  const sharedPane = document.getElementById('builder-shared-pane');
  const shareToggleBtn = document.getElementById('btn-toggle-share-paper');
  const shareNowBtn = document.getElementById('btn-share-now');
  const refreshSharedBtn = document.getElementById('btn-refresh-shared-papers');

  document.querySelectorAll('#builder-subtab-switch [data-builder-subtab]').forEach(b => {
    b.classList.toggle('active', b.dataset.builderSubtab === builderSubTab);
  });

  const isShared = builderSubTab === 'shared';
  composePane?.classList.toggle('hidden', isShared);
  sharedPane?.classList.toggle('hidden', !isShared);
  shareToggleBtn?.classList.toggle('hidden', isShared);
  shareNowBtn?.classList.toggle('hidden', isShared);
  refreshSharedBtn?.classList.toggle('hidden', !isShared);
  updateShareToggleUI();
  updateSharedPapersBadge();

  if (isShared) {
    if (sharedPapers === null) loadSharedPapers(false);
    renderSharedPapersLibrary();
  } else {
    syncBuilderConfigInputs();
    renderSmartKPCheckboxes();
    renderBuilderBasketAndPreview();
    if (sharedPapers === null && !sharedPapersLoading) {
      // Quietly fetch count for the tab badge
      loadSharedPapers(false);
    }
  }
}

function renderSharedPapersLibrary() {
  const grid = document.getElementById('shared-papers-grid');
  if (!grid) return;

  document.querySelectorAll('#shared-sort-switch [data-shared-sort]').forEach(b => {
    b.classList.toggle('active', b.dataset.sharedSort === sharedPapersSort);
  });

  if (sharedPapers === null || sharedPapersLoading) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="spinner"></div>
        <h3>正在加载「${escapeHtml(ACTIVE_COURSE.name)}」共享试卷库...</h3>
      </div>
    `;
    return;
  }

  const kw = sharedPapersSearch.trim().toLowerCase();
  const list = sharedPapers.filter(p => {
    if (!kw) return true;
    const hay = `${p.title || ''} ${p.description || ''} ${p.author_nickname || ''}`.toLowerCase();
    return hay.includes(kw);
  });

  if (!sharedPapers.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>「${escapeHtml(ACTIVE_COURSE.name)}」共享试卷库暂为空</h3>
        <p>在「自主组卷 &amp; 预览」组好试卷并导出下载时，选择「是，共享并下载」，即可成为本课程第一位共享试卷的同学！</p>
        <button type="button" class="btn btn-primary" style="margin-top:12px;" data-sp-goto-compose="1">去自主组卷并共享第一套试卷 →</button>
      </div>
    `;
    return;
  }

  if (!list.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <h3>未找到包含「${escapeHtml(sharedPapersSearch)}」的共享试卷</h3>
        <p>请尝试清空关键词或更换搜索词。</p>
      </div>
    `;
    return;
  }

  const cardsHtml = list.map(p => {
    const dt = p.created_at
      ? new Date(p.created_at).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '';
    const validItems = (Array.isArray(p.paper_items) ? p.paper_items : []).filter(it => QUESTION_BY_ID.has(it.id));
    const typesSet = Array.from(new Set(validItems.map(it => it.typeName || QUESTION_BY_ID.get(it.id)?.question_type).filter(Boolean)));
    const canDelete = Boolean(p.is_mine || currentUserProfile.is_admin);
    const deleteLabel = !p.is_mine && currentUserProfile.is_admin ? '管理员删除' : '删除';
    return `
      <article class="sp-card ${p.author_is_admin ? 'is-admin-paper' : ''} ${p.is_mine ? 'is-mine' : ''}" data-sp-id="${escapeHtml(p.id)}">
        <div class="sp-card-top">
          <div class="sp-badges">
            <span class="badge badge-paper">${Number(p.question_count) || validItems.length} 题 · ${Number(p.total_score) || 0} 分</span>
            ${p.is_mine ? '<span class="rank-me-pill">我共享的</span>' : ''}
            ${typesSet.slice(0, 3).map(t => `<span class="badge badge-type">${escapeHtml(t)}</span>`).join('')}
          </div>
          <span class="sp-date">${escapeHtml(dt)}</span>
        </div>

        <h3 class="sp-title">${escapeHtml(p.title)}</h3>
        ${p.description ? `<p class="sp-desc">${escapeHtml(p.description)}</p>` : ''}

        <div class="sp-meta-strip">
          <div class="sp-author">
            <span class="sp-author-avatar ${p.author_is_admin ? 'is-admin' : ''}">${escapeHtml(getAvatarInitial(p.author_nickname))}</span>
            <span class="sp-author-label">共享者：</span>
            <strong class="sp-author-nick">${escapeHtml(p.author_nickname || '小七仔')}</strong>
            ${renderAdminBadgeHTML(p.author_is_admin)}
          </div>
          <div class="sp-counters">
            <span class="sp-stat-pill" title="累计下载次数">下载 <strong>${Number(p.download_count) || 0}</strong></span>
            <button type="button" class="sp-like-btn ${p.liked_by_me ? 'liked' : ''}" data-sp-act="like" data-sp-id="${escapeHtml(p.id)}" title="${p.liked_by_me ? '取消点赞' : '给这份试卷点赞'}">
              <span>${p.liked_by_me ? '已赞' : '点赞'}</span>
              <strong>${Number(p.like_count) || 0}</strong>
            </button>
          </div>
        </div>

        <div class="sp-actions">
          <button type="button" class="btn btn-sm" data-sp-act="load" data-sp-id="${escapeHtml(p.id)}">载入预览</button>
          <button type="button" class="btn btn-sm btn-primary" data-sp-act="dl-blank" data-sp-id="${escapeHtml(p.id)}">下载空白卷</button>
          <button type="button" class="btn btn-sm btn-blue" data-sp-act="dl-answer" data-sp-id="${escapeHtml(p.id)}">下载蓝字答案</button>
          ${canDelete ? `<button type="button" class="btn btn-sm btn-danger-ghost sp-del-btn" data-sp-act="delete" data-sp-id="${escapeHtml(p.id)}">${deleteLabel}</button>` : ''}
        </div>
      </article>
    `;
  }).join('');

  grid.innerHTML = `
    <div class="leaderboard-intro" style="margin-bottom:12px;">
      <span><strong>${escapeHtml(ACTIVE_COURSE.name)} · 共享试卷库</strong>（共 ${list.length} 套）· 各课程共享试卷完全独立互不相通</span>
      <span style="font-size:12px;color:var(--text-muted);">仅展示昵称、下载量与点赞量 · 仅发布者本人与管理员可删除</span>
    </div>
    <div class="sp-grid">${cardsHtml}</div>
  `;
}

function openSharePaperModal({ mode = 'download', showAnswers = false } = {}) {
  const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  if (!basketItems.length) {
    showToast('当前组卷篮为空，请先选择或一键生成试题！');
    return;
  }

  pendingShareContext = { mode, showAnswers };
  const cfg = store.getPaperConfig();
  const totalScore = basketItems.reduce((s, it) => s + (Number(it.score) || 0), 0);
  const nick = (currentUserProfile.nickname || '小七仔').trim() || '小七仔';

  const titleEl = document.getElementById('share-modal-title');
  const introEl = document.getElementById('share-modal-intro');
  const metaEl = document.getElementById('share-meta-preview');
  const titleInp = document.getElementById('input-share-title');
  const descInp = document.getElementById('input-share-desc');
  const errEl = document.getElementById('share-modal-error');
  const yesBtn = document.getElementById('btn-confirm-share-yes');
  const noBtn = document.getElementById('btn-confirm-share-no');

  if (titleEl) {
    titleEl.textContent = mode === 'download' ? '下载前提醒：是否共享这套模拟试卷？' : '共享当前试卷至「共享试卷库」';
  }
  if (introEl) {
    introEl.innerHTML = mode === 'download'
      ? `选择「是」将把你组好的这份试卷加入本课程的<strong>「共享试卷库」</strong>并立即下载${showAnswers ? '蓝字答案' : '空白试卷'} PDF；仅展示你的昵称，绝不显示邮箱。`
      : '确认共享后，全校同学均可在本课程的<strong>「共享试卷库」</strong>中预览、下载并点赞你组的这份试卷；仅展示你的昵称，绝不显示邮箱。';
  }
  if (metaEl) {
    metaEl.innerHTML = `
      <span>共享署名：<strong>${escapeHtml(nick)}</strong> ${renderAdminBadgeHTML(currentUserProfile.is_admin)}</span>
      <span>课程：<strong>${escapeHtml(ACTIVE_COURSE.name)}</strong></span>
      <span>题量：<strong>${basketItems.length} 题 · ${totalScore} 分</strong></span>
    `;
  }
  if (titleInp) titleInp.value = cfg.title || `${ACTIVE_COURSE.name}模拟试卷`;
  if (descInp) descInp.value = '';
  if (errEl) {
    errEl.textContent = '';
    errEl.className = 'uc-nickname-msg';
  }
  if (yesBtn) {
    yesBtn.disabled = false;
    yesBtn.textContent = mode === 'download'
      ? `是，共享并下载${showAnswers ? '蓝字答案' : '空白卷'} PDF`
      : '确认共享至试卷库';
  }
  if (noBtn) {
    noBtn.classList.toggle('hidden', mode !== 'download');
    noBtn.textContent = '否，仅自己下载 PDF';
  }

  document.getElementById('modal-share-paper-confirm')?.classList.add('open');
}

function closeSharePaperModal() {
  pendingShareContext = null;
  document.getElementById('modal-share-paper-confirm')?.classList.remove('open');
}

function handleDownloadExamClick(showAnswers) {
  if (isExportingPdf) {
    showToast('正在生成上一份 PDF，请稍候...');
    return;
  }
  const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
  if (!basketItems.length) {
    showToast('当前组卷篮为空，请先选择或一键生成试题！');
    return;
  }
  const cfg = store.getPaperConfig();
  const compKey = getCurrentPaperCompositionKey(basketItems, cfg.title);

  // If this exact unmodified paper was loaded from Shared Library, skip share prompt & bump its download count
  if (loadedSharedPaperId && loadedSharedPaperKey === compKey) {
    const spId = loadedSharedPaperId;
    exportExamPDF(showAnswers).then(() => {
      incrementSharedPaperDownload(spId)
        .then(newCnt => {
          const hit = (sharedPapers || []).find(x => x.id === spId);
          if (hit && newCnt) hit.download_count = newCnt;
        })
        .catch(() => {});
    });
    return;
  }

  // If user already shared this exact composition, skip re-prompting & increment its download count
  const alreadySharedId = lastSharedCompositionMap.get(compKey);
  if (alreadySharedId) {
    exportExamPDF(showAnswers).then(() => {
      incrementSharedPaperDownload(alreadySharedId)
        .then(newCnt => {
          const hit = (sharedPapers || []).find(x => x.id === alreadySharedId);
          if (hit && newCnt) hit.download_count = newCnt;
        })
        .catch(() => {});
    });
    return;
  }

  if (shareOnDownloadEnabled) {
    openSharePaperModal({ mode: 'download', showAnswers });
    return;
  }

  exportExamPDF(showAnswers);
}

async function exportSharedPaperDirectPDF(paper, showAnswers, triggerBtn = null) {
  if (isExportingPdf) {
    showToast('正在生成上一份 PDF，请稍候...');
    return;
  }
  const items = (Array.isArray(paper.paper_items) ? paper.paper_items : []).filter(it => QUESTION_BY_ID.has(it.id));
  const sections = groupPaperSections(items, QUESTION_BY_ID, getEffectiveCourseTypeOrder());
  if (!sections.length) {
    showToast('该共享试卷在当前题库中无可用试题。');
    return;
  }

  const effConfig = {
    ...makeDefaultHeader(1, ACTIVE_COURSE),
    ...(paper.paper_config || {}),
    title: paper.title || paper.paper_config?.title || `${ACTIVE_COURSE.name}模拟试卷`,
    examLanguage: ACTIVE_COURSE?.exam_language || 'zh',
    courseId: ACTIVE_COURSE?.course_id || 'pde'
  };
  const baseName = (effConfig.title || `${ACTIVE_COURSE.name}模拟试卷`).replace(/[\\/:*?"<>|]/g, '_');
  const suffix = showAnswers ? '_蓝字参考答案' : '_空白试卷';
  const targetFilename = `${baseName}${suffix}.pdf`;

  const origText = triggerBtn?.textContent || '';
  isExportingPdf = true;
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = '正在生成 PDF...';
  }
  showToast(`正在生成高清 A4 ${showAnswers ? '蓝字答案' : '空白试卷'} PDF，即将自动下载...`, 2600);

  try {
    const { blob, pageCount } = await generateDirectExamPdfBlob(effConfig, sections, showAnswers, {
      onProgress(curr, total) {
        if (triggerBtn) triggerBtn.textContent = `生成中 (${curr}/${total})...`;
      }
    });
    downloadBlob(blob, targetFilename);
    showToast(`已直接下载（共 ${pageCount} 页）：${targetFilename}`, 3600);

    try {
      const newCount = await incrementSharedPaperDownload(paper.id);
      if (newCount > 0) {
        paper.download_count = newCount;
        renderSharedPapersLibrary();
      }
    } catch (e) {
      console.warn('Download counter increment warning:', e);
    }
  } catch (err) {
    console.error('Shared paper PDF export failed:', err);
    showToast(`PDF 生成失败：${err?.message || '请稍后重试'}`, 4200);
  } finally {
    isExportingPdf = false;
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = origText;
    }
  }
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
  } else if (tab === 'summary') {
    floatingBasketOpen = false;
    renderSummaryView();
  } else if (tab === 'wrong') {
    renderWrongView();
  } else if (tab === 'builder') {
    floatingBasketOpen = false;
    renderBuilderSubView();
  }
  renderFloatingBasket();
}

// ---- Global Event Delegation ----
function bindEvents() {
  // Course Switcher Dropdown (permanently unlocked courses enter directly with zero password prompt!)
  document.getElementById('course-switcher')?.addEventListener('change', async e => {
    const targetId = e.target.value;
    if (targetId === ACTIVE_COURSE.course_id) return;
    const targetCourse = COURSE_CATALOG.find(c => c.course_id === targetId);
    if (!targetCourse) return;

    if (targetCourse.requires_password && !getUnlockedCourseFromMemory(targetCourse.course_id)) {
      if (PERMANENTLY_UNLOCKED_COURSES.has(targetCourse.course_id)) {
        showToast(`正在免密加载「${targetCourse.name}」题库与笔记...`, 2200);
        try {
          const record = await unlockPasswordCourse(targetCourse.course_id, '');
          await activateCourse(record.course || targetCourse, { preloadedRecord: record });
          showToast(`已切换至「${targetCourse.name}」课程题库（已免密）`);
        } catch (err) {
          if (err?.needsPassword) {
            PERMANENTLY_UNLOCKED_COURSES.delete(targetCourse.course_id);
            openCourseUnlockModal(targetCourse);
          } else {
            showToast(`加载失败：${err.message}`);
            e.target.value = ACTIVE_COURSE.course_id;
          }
        }
        return;
      }
      openCourseUnlockModal(targetCourse);
      return;
    }

    try {
      await activateCourse(targetCourse);
      showToast(`已切换至「${targetCourse.name}」课程题库`);
    } catch (err) {
      showToast(`切换失败：${err.message}`);
      e.target.value = ACTIVE_COURSE.course_id;
    }
  });

  // Course Unlock Password Modal (first-time unlock binds permanently to the student's account!)
  document.getElementById('btn-cancel-course-unlock')?.addEventListener('click', cancelCourseUnlockModal);
  document.getElementById('modal-course-unlock')?.addEventListener('click', e => {
    if (e.target.id === 'modal-course-unlock') cancelCourseUnlockModal();
  });
  document.getElementById('form-course-unlock')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!PENDING_UNLOCK_COURSE) return;
    const pwd = document.getElementById('input-course-password').value;
    const errEl = document.getElementById('course-unlock-error');
    const submitBtn = document.getElementById('btn-submit-course-unlock');

    errEl.classList.add('hidden');
    errEl.textContent = '';
    submitBtn.disabled = true;
    submitBtn.textContent = '正在验证密码并加载题库...';

    try {
      const record = await unlockPasswordCourse(PENDING_UNLOCK_COURSE.course_id, pwd);
      const targetCourse = record.course || PENDING_UNLOCK_COURSE;
      PERMANENTLY_UNLOCKED_COURSES.add(targetCourse.course_id);
      PENDING_UNLOCK_COURSE = null;
      document.getElementById('modal-course-unlock').classList.remove('open');
      await activateCourse(targetCourse, { preloadedRecord: record });
      showToast(`已解锁「${targetCourse.name}」（共 ${ALL_PAPERS.length} 套 · ${ALL_QUESTIONS.length} 题），后续登录无需再输密码！`, 4000);
    } catch (err) {
      errEl.textContent = err?.message || '密码错误，请核对后再试。';
      errEl.classList.remove('hidden');
      document.getElementById('input-course-password').select();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '验证密码并进入课程';
    }
  });

  // Global Bilingual Language Mode Switcher
  document.getElementById('bilingual-mode-switch')?.addEventListener('click', e => {
    const btn = e.target.closest('button[data-lang]');
    if (!btn) return;
    bilingualMode = btn.dataset.lang;
    cardLangOverrides.clear();
    document.querySelectorAll('#bilingual-mode-switch button').forEach(b =>
      b.classList.toggle('active', b === btn)
    );
    if (activeTab === 'practice') renderPracticeView();
    else if (activeTab === 'wrong') renderWrongView();
    else if (activeTab === 'knowledge') renderKnowledgeSection();
  });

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

  document.getElementById('filter-mode-chips')?.addEventListener('click', e => {
    const btn = e.target.closest('.filter-chip[data-qmode]');
    if (!btn) return;
    filterState.mode = btn.dataset.qmode || 'ALL';
    currentPage = 1;
    focusIndex = 0;
    renderFilterSidebar();
    renderPracticeView();
  });

  document.getElementById('filter-paper-tree')?.addEventListener('click', e => {
    const folderBtn = e.target.closest('[data-paper-folder]');
    if (folderBtn) {
      const key = folderBtn.dataset.paperFolder;
      if (expandedPaperFolders.has(key)) expandedPaperFolders.delete(key);
      else expandedPaperFolders.add(key);
      renderFilterSidebar();
      return;
    }
    const pickBtn = e.target.closest('[data-paper-pick]');
    if (pickBtn) {
      const val = pickBtn.dataset.paperPick || 'ALL';
      filterState.paper = (val !== 'ALL' && filterState.paper === val) ? 'ALL' : val;
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      renderPracticeView();
    }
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
      if (filterState.kps.includes(kp)) {
        filterState.kps = filterState.kps.filter(x => x !== kp);
      } else {
        filterState.kps = [...filterState.kps, kp];
      }
      filterState.chapter = 'ALL';
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      renderPracticeView();
    } else if (chBtn) {
      const ch = chBtn.dataset.chapter;
      filterState.chapter = filterState.chapter === ch ? 'ALL' : ch;
      filterState.kps = [];
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      renderPracticeView();
    }
  });

  // Remove individual active filter chips (including each single # KP!) directly from top bar
  document.getElementById('active-filter-pills')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-remove-filter]');
    if (!btn) return;
    const kind = btn.dataset.removeFilter;
    const val = btn.dataset.removeVal || '';
    if (kind === 'all') {
      filterState = {
        search: '', type: 'ALL', mode: 'ALL', paper: 'ALL', status: 'ALL',
        chapter: 'ALL', kps: [], dedupe: false, shuffle: false
      };
      expandedPaperFolders.clear();
      document.getElementById('filter-search').value = '';
      document.getElementById('filter-status-select').value = 'ALL';
      document.getElementById('toggle-dedupe').checked = false;
      document.getElementById('toggle-shuffle').checked = false;
    } else if (kind === 'type') {
      filterState.type = 'ALL';
    } else if (kind === 'mode') {
      filterState.mode = 'ALL';
    } else if (kind === 'paper') {
      filterState.paper = 'ALL';
    } else if (kind === 'chapter') {
      filterState.chapter = 'ALL';
    } else if (kind === 'kp') {
      filterState.kps = filterState.kps.filter(x => x !== val);
    } else if (kind === 'status') {
      filterState.status = 'ALL';
      const stSel = document.getElementById('filter-status-select');
      if (stSel) stSel.value = 'ALL';
    } else if (kind === 'search') {
      filterState.search = '';
      const sInp = document.getElementById('filter-search');
      if (sInp) sInp.value = '';
    }
    currentPage = 1;
    focusIndex = 0;
    renderFilterSidebar();
    renderPracticeView();
  });

  document.getElementById('btn-reset-filters').addEventListener('click', () => {
    filterState = {
      search: '', type: 'ALL', mode: 'ALL', paper: 'ALL', status: 'ALL',
      chapter: 'ALL', kps: [], dedupe: false, shuffle: false
    };
    expandedPaperFolders.clear();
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
    if (filtered.length > 30 && !confirm(`当前筛选共有 ${filtered.length} 道题，确定全部加入组卷篮吗？`)) {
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

  // Delegated card actions across Practice, Wrong, and Leaderboard views
  const handleCardClick = e => {
    // Per-card bilingual language toggle
    const langBtn = e.target.closest('[data-card-lang]');
    if (langBtn) {
      cardLangOverrides.set(langBtn.dataset.id, langBtn.dataset.cardLang);
      if (activeTab === 'practice') renderPracticeView();
      else if (activeTab === 'wrong') renderWrongView();
      else if (activeTab === 'knowledge') renderKnowledgeSection();
      return;
    }

    // Toggle # KP filter tag directly from any question card (supports stacking & individual removal)
    const kpTag = e.target.closest('[data-jump-kp]');
    if (kpTag) {
      const kp = kpTag.dataset.jumpKp;
      if (filterState.kps.includes(kp)) {
        filterState.kps = filterState.kps.filter(x => x !== kp);
      } else {
        filterState.kps = [...filterState.kps, kp];
        filterState.chapter = 'ALL';
      }
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      if (activeTab !== 'practice') switchTab('practice');
      else renderPracticeView();
      return;
    }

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
    } else if (act === 'toggle-note') {
      if (openNoteIds.has(qid)) openNoteIds.delete(qid);
      else openNoteIds.add(qid);
    } else if (act === 'goto-my-notes') {
      summarySubTab = 'personal';
      switchTab('summary');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    } else if (act === 'wrong') {
      const nowWrong = store.toggleWrong(qid);
      showToast(nowWrong ? '★ 已加入错题库' : '已移出错题库');
    } else if (act === 'mastered') {
      const prevLevel = getCurrentCourseMasteryInfo().rank.level;
      const nowM = store.toggleMastered(qid);
      const nextInfo = getCurrentCourseMasteryInfo();
      if (nowM && nextInfo.rank.level > prevLevel) {
        showToast(`境界晋升！已解锁「${nextInfo.rank.code} ${nextInfo.rank.title}」（${nextInfo.pctDisplay}）`, 3600);
      } else {
        showToast(nowM ? '✓ 已标记为掌握' : '已取消掌握标记');
      }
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
      const qid = e.target.dataset.noteId;
      const val = e.target.value;
      store.setNote(qid, val);
      const box = e.target.closest('.q-note-box');
      if (box) {
        let preview = box.querySelector('.pn-math-preview');
        if (/\$[^$\n]+\$/.test(val)) {
          if (!preview) {
            preview = document.createElement('div');
            preview.className = 'pn-math-preview';
            e.target.insertAdjacentElement('afterend', preview);
          }
          preview.innerHTML = `<span class="pn-preview-tag">公式预览</span><div class="pn-preview-content">${renderMathHTML(val)}</div>`;
        } else if (preview) {
          preview.remove();
        }
      }
      const badgeEl = document.getElementById('badge-personal-notes');
      if (badgeEl) badgeEl.textContent = String(getCourseNotedQuestions(ALL_QUESTIONS, store).length);
    }
  };

  document.getElementById('practice-content').addEventListener('click', handleCardClick);
  document.getElementById('practice-content').addEventListener('input', handleNoteInput);
  document.getElementById('wrong-list-container').addEventListener('click', handleCardClick);
  document.getElementById('wrong-list-container').addEventListener('input', handleNoteInput);
  document.getElementById('campus-leaderboard-panel').addEventListener('click', e => {
    const sortBtn = e.target.closest('[data-rank-sort]');
    if (sortBtn) {
      const nextSort = sortBtn.dataset.rankSort === 'duration' ? 'duration' : 'progress';
      if (nextSort !== studyLeaderboardSort) {
        studyLeaderboardSort = nextSort;
        loadStudyLeaderboard(true);
      }
      return;
    }
    if (e.target.closest('[data-open-user-center]')) {
      openUserCenterModal();
      return;
    }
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
    if (knowledgeSubTab === 'study-rank') loadStudyLeaderboard(false);
    else if (knowledgeSubTab === 'top-wrong') loadCampusTopWrong(false);
  });

  document.getElementById('btn-refresh-top-wrong').addEventListener('click', () => {
    if (knowledgeSubTab === 'study-rank') {
      loadStudyLeaderboard(true);
      showToast('已刷新实时刷题排行榜');
    } else {
      loadCampusTopWrong(true);
      showToast('已刷新匿名高频错题榜');
    }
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
      const prevLevel = getCurrentCourseMasteryInfo().rank.level;
      const nowM = store.toggleMastered(q.id);
      const nextInfo = getCurrentCourseMasteryInfo();
      if (nowM && nextInfo.rank.level > prevLevel) {
        showToast(`境界晋升！已解锁「${nextInfo.rank.code} ${nextInfo.rank.title}」（${nextInfo.pctDisplay}）`, 3600);
      } else {
        showToast(nowM ? '✓ 已标记掌握' : '已取消掌握标记');
      }
      renderPracticeView();
    } else if (e.key.toLowerCase() === 'p') {
      const added = store.toggleInPaper(q);
      showToast(added ? '+ 已加入组卷篮' : '已从组卷篮移除');
      renderPracticeView();
    }
  });

  // Knowledge Map View clicks (Mind-Map + List toggle)
  document.getElementById('kp-map-mode-switch')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-map-view]');
    if (!btn) return;
    kpMapViewMode = btn.dataset.mapView === 'list' ? 'list' : 'mindmap';
    renderKnowledgeSection();
  });

  const mindMapRootEl = document.getElementById('kp-mindmap-root');
  mindMapRootEl?.addEventListener('input', handleNoteInput);
  mindMapRootEl?.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const leafEl = e.target.closest('[data-mm-open-leaf]');
    if (leafEl && !e.target.closest('button')) {
      e.preventDefault();
      leafEl.click();
    }
  });
  mindMapRootEl?.addEventListener('click', e => {
    // 1. Pin/unpin smart exam KP inside mind-map
    const smartBtn = e.target.closest('[data-mm-toggle-smart]');
    if (smartBtn) {
      e.stopPropagation();
      const kp = smartBtn.dataset.mmToggleSmart;
      if (smartSelectedKPs.has(kp)) smartSelectedKPs.delete(kp);
      else smartSelectedKPs.add(kp);
      renderKnowledgeSection();
      showToast(smartSelectedKPs.has(kp) ? `已勾选「${kp}」为组卷重点` : `已取消「${kp}」`);
      return;
    }

    // 2. Jump directly to matching section in「笔记与总结」
    const summaryJump = e.target.closest('[data-mm-jump-summary]');
    if (summaryJump) {
      const secId = summaryJump.dataset.mmJumpSummary;
      summarySubTab = 'summary';
      summaryFilterGroup = 'all';
      summarySearchQuery = '';
      const sInp = document.getElementById('summary-search-input');
      if (sInp) sInp.value = '';
      document.querySelectorAll('#summary-filter-pills .summary-pill').forEach(p => {
        p.classList.toggle('active', p.dataset.summaryGroup === 'all');
      });
      switchTab('summary');
      requestAnimationFrame(() => {
        const target = document.getElementById(`sec-${secId}`);
        if (target) {
          const details = target.querySelector('.summary-sec-collapse');
          if (details) details.open = true;
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      return;
    }

    // 3. Jump to practice filtered to a specific KP leaf
    const pracKp = e.target.closest('[data-mm-practice-kp]');
    if (pracKp) {
      filterState.kps = [pracKp.dataset.mmPracticeKp];
      filterState.chapter = 'ALL';
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      switchTab('practice');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // 4. Jump to practice filtered to a chapter branch
    const pracCh = e.target.closest('[data-mm-practice-chapter]');
    if (pracCh) {
      filterState.chapter = pracCh.dataset.mmPracticeChapter;
      filterState.kps = [];
      currentPage = 1;
      focusIndex = 0;
      renderFilterSidebar();
      switchTab('practice');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // 5. Add leaf questions to basket
    const addLeafBtn = e.target.closest('[data-mm-add-leaf-paper]');
    if (addLeafBtn) {
      const kp = addLeafBtn.dataset.mmAddLeafPaper;
      const qs = ALL_QUESTIONS.filter(q => (q.knowledge_points || []).includes(kp));
      let added = 0;
      qs.slice(0, 15).forEach(q => {
        if (!store.isInPaper(q.id)) {
          store.toggleInPaper(q);
          added++;
        }
      });
      renderFloatingBasket();
      renderKnowledgeSection();
      showToast(added ? `已将「${kp}」中的 ${added} 道题加入试题篮` : '该考点的题目已全部在试题篮中');
      return;
    }

    // 6. Expand all questions inside leaf detail panel
    if (e.target.closest('[data-mm-show-all-qs]')) {
      mindMapState.showAllQuestions = true;
      renderKnowledgeSection();
      return;
    }

    // 7. Close leaf detail panel
    if (e.target.closest('[data-mm-close-leaf]')) {
      mindMapState.kp = null;
      mindMapState.showAllQuestions = false;
      renderKnowledgeSection();
      return;
    }

    // 8. Switch mind-map mode (overview / full)
    const modeBtn = e.target.closest('[data-mm-mode]');
    if (modeBtn) {
      const nextMode = modeBtn.dataset.mmMode || 'overview';
      mindMapState.mode = nextMode;
      if (nextMode === 'overview') {
        mindMapState.chapter = null;
        mindMapState.kp = null;
        mindMapState.showAllQuestions = false;
      }
      renderKnowledgeSection();
      return;
    }

    // 9. Click a chapter branch -> drill into its concrete leaves
    const branchBtn = e.target.closest('[data-mm-open-branch]');
    if (branchBtn) {
      const chName = branchBtn.dataset.mmOpenBranch;
      mindMapState.mode = 'branch';
      mindMapState.chapter = chName;
      mindMapState.kp = null;
      mindMapState.showAllQuestions = false;
      renderKnowledgeSection();
      return;
    }

    // 10. Click a KP leaf -> show corresponding questions + summary jump right below
    const leafEl = e.target.closest('[data-mm-open-leaf]');
    if (leafEl) {
      const kpName = leafEl.dataset.mmOpenLeaf;
      const chName = leafEl.dataset.mmLeafChapter || mindMapState.chapter;
      if (mindMapState.mode === 'overview') {
        mindMapState.mode = 'branch';
      }
      mindMapState.chapter = chName;
      mindMapState.kp = kpName;
      mindMapState.showAllQuestions = false;
      renderKnowledgeSection();
      requestAnimationFrame(() => {
        document.getElementById('mm-leaf-detail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      return;
    }

    // 11. Delegate question card clicks inside leaf detail panel (reveal answer, wrong bank, basket, mastery)
    handleCardClick(e);
  });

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
      filterState.kps = [row.dataset.openKp];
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
    const curWrong = store.getWrongIds().filter(id => QUESTION_BY_ID.has(id));
    if (!curWrong.length) {
      showToast('当前课程错题库为空！');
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
    const items = store.getWrongIds()
      .map(id => QUESTION_BY_ID.get(id))
      .filter(Boolean)
      .map(q => ({
        id: q.id,
        score: Number(q.score) || 10,
        typeName: q.question_type || '解答题'
      }));
    if (!items.length) {
      showToast('当前课程错题库为空！');
      return;
    }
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
    const cs = store.getCourseBuilderState();
    const nextNum = (cs.paperConfig.seqNum || cs.paperCounter) + 1;
    const cn = toChineseNumber(nextNum);
    cs.paperCounter = Math.max(cs.paperCounter, nextNum);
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
    const defaults = ACTIVE_COURSE.default_type_quotas || {};
    document.querySelectorAll('#type-quota-grid input[data-quota-type]').forEach(inp => {
      inp.value = defaults[inp.dataset.quotaType] ?? 0;
    });
    runSmartGenerate({ preferWrong: false, preferRecent: true });
  });

  document.getElementById('btn-preset-recent').addEventListener('click', () => {
    document.getElementById('smart-prefer-recent').checked = true;
    runSmartGenerate({
      preferWrong: false,
      preferRecent: true,
      onlyExams: ACTIVE_COURSE.exam_language === 'en'
    });
  });

  document.getElementById('btn-preset-wrong').addEventListener('click', () => {
    const items = store.getWrongIds()
      .map(id => QUESTION_BY_ID.get(id))
      .filter(Boolean)
      .map(q => ({
        id: q.id,
        score: Number(q.score) || 10,
        typeName: q.question_type || '解答题'
      }));
    if (!items.length) {
      showToast('当前课程错题库目前为空，请先在刷题时收藏难题！');
      return;
    }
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

  // Basket item editing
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
        store.getPaperItems().map(it => QUESTION_BY_ID.get(it.id)?._normKey).filter(Boolean)
      );
      const candidates = ALL_QUESTIONS.filter(q =>
        q.question_type === curQ.question_type && !inBasketNorms.has(q._normKey)
      );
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
    if (!store.getPaperItems().length) return;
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
    clampFloatingBasketPosition();
  });

  initFloatingBasketEvents();
  initSummaryEvents();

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

  // Export & Save Buttons (download checks share reminder toggle!)
  document.getElementById('btn-export-exam-pdf').addEventListener('click', () => handleDownloadExamClick(false));
  document.getElementById('btn-export-answer-pdf').addEventListener('click', () => handleDownloadExamClick(true));

  // Builder Subtab Switch (自主组卷 & 预览 / 共享试卷库) & Share Controls
  document.getElementById('builder-subtab-switch')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-builder-subtab]');
    if (!btn) return;
    builderSubTab = btn.dataset.builderSubtab === 'shared' ? 'shared' : 'compose';
    renderBuilderSubView();
  });

  document.getElementById('btn-toggle-share-paper')?.addEventListener('click', () => {
    shareOnDownloadEnabled = !shareOnDownloadEnabled;
    try {
      localStorage.setItem('ouc_pde_share_prompt', shareOnDownloadEnabled ? '1' : '0');
    } catch {}
    updateShareToggleUI();
    showToast(
      shareOnDownloadEnabled
        ? '已开启「共享本卷」：导出下载 PDF 时将提醒确认是否共享至共享试卷库'
        : '已关闭「共享本卷」：导出下载时将直接下载、不再提醒共享'
    );
  });

  document.getElementById('btn-share-now')?.addEventListener('click', () => {
    openSharePaperModal({ mode: 'direct', showAnswers: false });
  });

  document.getElementById('btn-refresh-shared-papers')?.addEventListener('click', () => {
    loadSharedPapers(true);
    showToast('已刷新共享试卷库');
  });

  document.getElementById('shared-sort-switch')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-shared-sort]');
    if (!btn) return;
    sharedPapersSort = btn.dataset.sharedSort || 'newest';
    loadSharedPapers(true);
  });

  let sharedSearchTimer = null;
  document.getElementById('shared-search-input')?.addEventListener('input', e => {
    clearTimeout(sharedSearchTimer);
    sharedSearchTimer = setTimeout(() => {
      sharedPapersSearch = e.target.value || '';
      renderSharedPapersLibrary();
    }, 150);
  });

  document.getElementById('btn-shared-goto-compose')?.addEventListener('click', () => {
    builderSubTab = 'compose';
    renderBuilderSubView();
  });

  document.getElementById('shared-papers-grid')?.addEventListener('click', async e => {
    if (e.target.closest('[data-sp-goto-compose]')) {
      builderSubTab = 'compose';
      renderBuilderSubView();
      return;
    }
    const actBtn = e.target.closest('[data-sp-act]');
    if (!actBtn) return;
    const act = actBtn.dataset.spAct;
    const spId = actBtn.dataset.spId;
    const paper = (sharedPapers || []).find(x => x.id === spId);
    if (!paper) return;

    if (act === 'like') {
      actBtn.disabled = true;
      try {
        const res = await toggleSharedPaperLike(paper.id);
        paper.liked_by_me = Boolean(res.liked);
        paper.like_count = Number(res.like_count) || 0;
        renderSharedPapersLibrary();
      } catch (err) {
        showToast(`点赞失败：${err?.message || '请稍后重试'}`);
      } finally {
        actBtn.disabled = false;
      }
      return;
    }

    if (act === 'load') {
      const validItems = (Array.isArray(paper.paper_items) ? paper.paper_items : [])
        .filter(it => QUESTION_BY_ID.has(it.id))
        .map(it => ({
          id: it.id,
          score: Number(it.score) || 10,
          typeName: it.typeName || QUESTION_BY_ID.get(it.id)?.question_type || '解答题'
        }));
      if (!validItems.length) {
        showToast('该试卷在当前题库中无匹配试题');
        return;
      }
      const nextCfg = {
        ...makeDefaultHeader(store.getPaperCounter(), ACTIVE_COURSE),
        ...(paper.paper_config || {}),
        title: paper.title || paper.paper_config?.title || store.getPaperConfig().title
      };
      store.updatePaperConfig(nextCfg);
      store.setPaperItems(validItems);
      loadedSharedPaperId = paper.id;
      loadedSharedPaperKey = getCurrentPaperCompositionKey(validItems, nextCfg.title);
      builderSubTab = 'compose';
      renderBuilderSubView();
      showToast(`已载入「${paper.author_nickname}」共享的试卷，可预览微调或直接导出 PDF！`);
      return;
    }

    if (act === 'dl-blank') {
      await exportSharedPaperDirectPDF(paper, false, actBtn);
      return;
    }

    if (act === 'dl-answer') {
      await exportSharedPaperDirectPDF(paper, true, actBtn);
      return;
    }

    if (act === 'delete') {
      if (!confirm(`确定从共享试卷库中删除「${paper.title}」吗？`)) return;
      actBtn.disabled = true;
      try {
        await deleteSharedPaper(paper.id);
        sharedPapers = (sharedPapers || []).filter(x => x.id !== paper.id);
        updateSharedPapersBadge();
        renderSharedPapersLibrary();
        showToast('已从共享试卷库删除该试卷');
      } catch (err) {
        showToast(`删除失败：${err?.message || '请稍后重试'}`);
        actBtn.disabled = false;
      }
    }
  });

  // Share Confirmation Modal buttons
  document.getElementById('btn-cancel-share-modal')?.addEventListener('click', closeSharePaperModal);
  document.getElementById('btn-confirm-share-no')?.addEventListener('click', () => {
    const ctx = pendingShareContext;
    closeSharePaperModal();
    if (ctx && ctx.mode === 'download') {
      exportExamPDF(ctx.showAnswers);
    }
  });
  document.getElementById('btn-confirm-share-yes')?.addEventListener('click', async () => {
    const ctx = pendingShareContext;
    if (!ctx) return;
    const titleInp = document.getElementById('input-share-title');
    const descInp = document.getElementById('input-share-desc');
    const errEl = document.getElementById('share-modal-error');
    const yesBtn = document.getElementById('btn-confirm-share-yes');
    const shareTitle = (titleInp?.value || '').trim();
    const shareDesc = (descInp?.value || '').trim();

    if (!shareTitle) {
      if (errEl) {
        errEl.textContent = '请填写共享试卷名称。';
        errEl.className = 'uc-nickname-msg error';
      }
      titleInp?.focus();
      return;
    }

    const basketItems = store.getPaperItems().filter(it => QUESTION_BY_ID.has(it.id));
    if (!basketItems.length) {
      closeSharePaperModal();
      showToast('当前组卷篮为空');
      return;
    }

    const cfg = { ...store.getPaperConfig(), title: shareTitle };
    if (yesBtn) {
      yesBtn.disabled = true;
      yesBtn.textContent = '正在共享至试卷库...';
    }
    if (errEl) {
      errEl.textContent = '';
      errEl.className = 'uc-nickname-msg';
    }

    try {
      const created = await publishSharedPaper({
        courseId: ACTIVE_COURSE.course_id,
        title: shareTitle,
        description: shareDesc,
        paperConfig: cfg,
        paperItems: basketItems,
        initialDownloads: ctx.mode === 'download' ? 1 : 0
      });
      const compKey = getCurrentPaperCompositionKey(basketItems, store.getPaperConfig().title);
      if (created?.id) {
        lastSharedCompositionMap.set(compKey, created.id);
        lastSharedCompositionMap.set(getCurrentPaperCompositionKey(basketItems, shareTitle), created.id);
      }
      if (Array.isArray(sharedPapers)) {
        sharedPapers = [created, ...sharedPapers.filter(x => x.id !== created.id)];
      } else {
        sharedPapers = [created];
      }
      updateSharedPapersBadge();
      closeSharePaperModal();
      showToast(`已成功共享「${shareTitle}」至共享试卷库！`, 3400);

      if (ctx.mode === 'download') {
        await exportExamPDF(ctx.showAnswers);
      } else {
        builderSubTab = 'shared';
        renderBuilderSubView();
      }
    } catch (err) {
      if (errEl) {
        errEl.textContent = err?.message || '共享失败，请稍后重试。';
        errEl.className = 'uc-nickname-msg error';
      }
      if (yesBtn) {
        yesBtn.disabled = false;
        yesBtn.textContent = ctx.mode === 'download'
          ? `是，共享并下载${ctx.showAnswers ? '蓝字答案' : '空白卷'} PDF`
          : '确认共享至试卷库';
      }
    }
  });
  document.getElementById('btn-save-advance').addEventListener('click', () => {
    const rec = store.saveCurrentPaperAndAdvance();
    if (!rec) {
      showToast('请先添加至少一道试题再保存！');
      return;
    }
    const nextNum = store.getPaperCounter();
    const nextCn = toChineseNumber(nextNum);
    store.updatePaperConfig({
      ...makeDefaultHeader(nextNum, ACTIVE_COURSE),
      subject: store.getPaperConfig().subject,
      author: store.getPaperConfig().author,
      stationery: store.getPaperConfig().stationery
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

  // User Center Modal & Nickname Editor
  document.getElementById('btn-user-center')?.addEventListener('click', () => {
    openUserCenterModal();
  });

  document.getElementById('form-update-nickname')?.addEventListener('submit', async e => {
    e.preventDefault();
    const inp = document.getElementById('input-uc-nickname');
    const msgEl = document.getElementById('uc-nickname-msg');
    const saveBtn = document.getElementById('btn-save-nickname');
    const raw = (inp?.value || '').trim();

    const setMsg = (type, text) => {
      if (!msgEl) return;
      msgEl.textContent = text;
      msgEl.className = `uc-nickname-msg ${type}`;
    };

    if (!raw || raw.length > 20) {
      setMsg('error', '昵称长度需在 1–20 个字符之间。');
      inp?.focus();
      return;
    }
    if (raw.includes('@')) {
      setMsg('error', '为保护隐私，昵称中不能包含 @ 或邮箱地址。');
      inp?.focus();
      return;
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = '保存中...';
    }
    setMsg('', '');

    try {
      const updated = await updateMyNickname(raw);
      currentUserProfile.nickname = updated?.nickname || raw;
      currentUserProfile.seq_no = updated?.seq_no ?? currentUserProfile.seq_no;
      currentUserProfile.is_admin = Boolean(updated?.is_admin ?? currentUserProfile.is_admin);
      studyLeaderboard = null;
      sharedPapers = null;
      updateUserCenterUI();
      setMsg('success', `昵称已更新为「${currentUserProfile.nickname}」，排行榜与共享试卷库已实时同步！`);
      showToast(`昵称已修改为「${currentUserProfile.nickname}」`);
      loadStudyLeaderboard(true);
    } catch (err) {
      setMsg('error', err?.message || '昵称保存失败，请稍后重试。');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = '保存昵称';
      }
    }
  });

  document.getElementById('btn-uc-goto-rank')?.addEventListener('click', () => {
    document.getElementById('modal-user-center')?.classList.remove('open');
    knowledgeSubTab = 'study-rank';
    switchTab('knowledge');
    loadStudyLeaderboard(true);
  });

  // Backup / Restore Modal
  document.getElementById('btn-backup-modal').addEventListener('click', () => {
    document.getElementById('modal-user-center')?.classList.remove('open');
    document.getElementById('modal-backup').classList.add('open');
  });
  document.getElementById('btn-export-backup').addEventListener('click', () => {
    const json = store.exportBackupJSON();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const dt = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, `海德数学题库进度备份_${dt}.json`);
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
    } catch {
      showToast('❌ 导入失败：JSON 格式无效');
    } finally {
      e.target.value = '';
    }
  });

  // Version Update Announcement Modal (per-course scoped + shared global, manual close ONLY, cloud-synced!)
  const closeChangelogModal = () => {
    markCourseReleasesSeen(store, ACTIVE_COURSE?.course_id || 'pde', getActiveCourseRemoteChangelog());
    document.getElementById('modal-changelog')?.classList.remove('open');
  };

  document.getElementById('btn-open-changelog')?.addEventListener('click', () => {
    openScopedChangelogModal({ force: true });
  });
  document.getElementById('btn-uc-open-changelog')?.addEventListener('click', () => {
    document.getElementById('modal-user-center')?.classList.remove('open');
    openScopedChangelogModal({ force: true });
  });
  document.getElementById('btn-backup-open-changelog')?.addEventListener('click', () => {
    document.getElementById('modal-backup')?.classList.remove('open');
    openScopedChangelogModal({ force: true });
  });
  document.getElementById('btn-close-changelog-x')?.addEventListener('click', closeChangelogModal);
  document.getElementById('btn-ack-changelog')?.addEventListener('click', closeChangelogModal);

  // Close generic modals (modal-course-unlock & modal-changelog require explicit button click)
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).classList.remove('open');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach(bg => {
    if (bg.id === 'modal-course-unlock' || bg.id === 'modal-changelog' || bg.id === 'modal-share-paper-confirm') return;
    bg.addEventListener('click', e => {
      if (e.target === bg) bg.classList.remove('open');
    });
  });

  store.subscribe(() => {
    updateGlobalStats();
  });

  // Sign out button (inside User Center; clears in-memory password-gated courses immediately!)
  document.getElementById('btn-sign-out').addEventListener('click', async () => {
    document.getElementById('modal-user-center')?.classList.remove('open');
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
      pill.textContent = '同步中...';
      pill.title = '正在将学习进度保存至云端...';
    } else if (status === 'error') {
      pill.classList.add('error');
      pill.textContent = '本地暂存';
      pill.title = `云端同步暂时异常（${detail}），数据已保留在本地，稍后将自动重试`;
    } else {
      pill.textContent = '云端已同步';
      pill.title = ACTIVE_COURSE.requires_password
        ? '个人进度已云端同步 · 授权状态已绑定海大账号（后续登录免密直达）'
        : (bankFromCache
          ? '个人进度已云端同步 · 题库命中本地版本缓存（秒开省流量）'
          : '错题库、笔记与历史模拟试卷已同步至你的海大邮箱账号');
      campusTopWrong = null;
      studyLeaderboard = null;
      const ucOpen = document.getElementById('modal-user-center')?.classList.contains('open');
      if ((activeTab === 'knowledge' && knowledgeSubTab === 'study-rank') || ucOpen) {
        loadStudyLeaderboard(true);
      }
    }
  });
}

function handleSignedOut(notice = '') {
  stopStudyTimeTracker();
  activeUserId = null;
  bankLoaded = false;
  floatingBasketOpen = false;
  studyLeaderboard = null;
  sharedPapers = null;
  lastSharedCompositionMap.clear();
  loadedSharedPaperId = null;
  loadedSharedPaperKey = null;
  pendingShareContext = null;
  currentUserProfile = { nickname: '小七仔', seq_no: null, is_admin: false, course_study_seconds: {}, email: '' };
  document.getElementById('modal-user-center')?.classList.remove('open');
  document.getElementById('modal-share-paper-confirm')?.classList.remove('open');
  document.getElementById('floating-basket-root')?.classList.add('hidden');
  PERMANENTLY_UNLOCKED_COURSES.clear();
  clearUnlockedCourseMemory();
  ALL_PAPERS = [];
  ALL_QUESTIONS = [];
  QUESTION_BY_ID = new Map();
  revealedIds.clear();
  cardLangOverrides.clear();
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

  if (activeUserId === user.id && bankLoaded) {
    showMainAppShell(user.email);
    return;
  }

  activeUserId = user.id;
  currentUserProfile.email = user.email || '';
  showMainAppShell(user.email);

  const contentEl = document.getElementById('practice-content');
  contentEl.innerHTML = `
    <div class="empty-state">
      <div class="spinner"></div>
      <h3>正在从云端加载课程目录与您的个人学习记录...</h3>
      <p>已验证海大校园账号：${escapeHtml(user.email)}</p>
    </div>
  `;

  try {
    const [, , catalog, profile, unlockedIds] = await Promise.all([
      waitForKatex(2500),
      store.bindUser(user.id),
      fetchCourseCatalog(),
      fetchMyUserProfile().catch(err => {
        console.warn('Profile bootstrap warning:', err);
        return null;
      }),
      fetchMyUnlockedCourseIds().catch(() => new Set())
    ]);
    PERMANENTLY_UNLOCKED_COURSES = unlockedIds instanceof Set ? unlockedIds : new Set();
    if (profile) {
      currentUserProfile = {
        nickname: profile.nickname || '小七仔',
        seq_no: profile.seq_no ?? null,
        is_admin: Boolean(profile.is_admin),
        course_study_seconds: (profile.course_study_seconds && typeof profile.course_study_seconds === 'object')
          ? profile.course_study_seconds
          : {},
        email: user.email || ''
      };
    }
    COURSE_CATALOG = catalog;
    const defaultCourse = COURSE_CATALOG.find(c => c.is_default) || COURSE_CATALOG[0];

    if (!eventsBound) {
      bindEvents();
      eventsBound = true;
    }

    await activateCourse(defaultCourse);
    bankLoaded = true;
    startStudyTimeTracker();
    updateUserCenterUI();
    renderFloatingBasket();
    checkLocalLatexServer();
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
