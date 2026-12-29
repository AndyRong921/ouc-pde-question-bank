/**
 * Hybrid Cloud (Supabase PostgreSQL) + LocalStorage-cached multi-course study state manager:
 * - Wrong / hard questions bank (错题库) with timestamps (keyed by globally unique question ID)
 * - Mastered questions tracking (已掌握)
 * - Personal notes per question (个人笔记)
 * - Per-course Exam Paper Builder state (组卷篮 + 卷头配置 + 历史组卷记录)
 *   - Default course ('pde') stays in top-level fields for 100% backward compatibility
 *   - Additional courses (e.g. 'bayes_test') store their builder state inside `courseStates[courseId]`
 */

import { toChineseNumber } from './latexGenerator.js?v=20261229n';
import { fetchCloudStudyState, saveCloudStudyState } from './supabaseClient.js?v=20261229n';

const STORAGE_PREFIX = 'ouc_pde_qbank_state_v2_';
const LEGACY_STORAGE_KEY = 'ouc_pde_qbank_state_v1';

export function makeDefaultHeader(seqNum = 1, courseMeta = null) {
  const cn = toChineseNumber(seqNum);
  const cfg = courseMeta?.default_exam_config || {};
  const isEn = courseMeta?.exam_language === 'en';
  const subject = cfg.subject || '数学物理方程';
  return {
    seqNum,
    title: isEn
      ? `中国海洋大学全日制本科课程期末考试模拟试卷（${cn}）`
      : `中国海洋大学全日制本科课程期末考试模拟试卷（${cn}）`,
    year: cfg.year || '2026',
    semester: cfg.semester || '秋',
    subject,
    college: cfg.college || '海德学院',
    paperType: `模拟（${cn}）`,
    author: cfg.author || '方钟波',
    reviewer: cfg.reviewer || '',
    stationery: cfg.stationery || '无',
    answerBadge: cfg.answerBadge !== false
  };
}

function defaultState() {
  return {
    wrongMap: {},
    masteredMap: {},
    notesMap: {},
    paperCounter: 1,
    paperConfig: makeDefaultHeader(1),
    paperItems: [],
    savedPapers: [],
    courseStates: {}
  };
}

function mergeWithDefaults(partial) {
  const base = defaultState();
  const counter = Number(partial?.paperCounter || partial?.paper_counter || 1);
  const rawCfg = partial?.paperConfig || partial?.paper_config || {};
  const rawCourseStates = partial?.courseStates || partial?.course_states || {};
  return {
    wrongMap: partial?.wrongMap || partial?.wrong_map || base.wrongMap,
    masteredMap: partial?.masteredMap || partial?.mastered_map || base.masteredMap,
    notesMap: partial?.notesMap || partial?.notes_map || base.notesMap,
    paperCounter: counter,
    paperConfig: {
      ...makeDefaultHeader(counter),
      ...(rawCfg && typeof rawCfg === 'object' ? rawCfg : {})
    },
    paperItems: Array.isArray(partial?.paperItems || partial?.paper_items)
      ? (partial?.paperItems || partial?.paper_items)
      : [],
    savedPapers: Array.isArray(partial?.savedPapers || partial?.saved_papers)
      ? (partial?.savedPapers || partial?.saved_papers)
      : [],
    courseStates: rawCourseStates && typeof rawCourseStates === 'object' ? rawCourseStates : {}
  };
}

class StudyStore {
  constructor() {
    this.userId = null;
    this.activeCourseId = 'pde';
    this.activeCourseMeta = null;
    this.state = defaultState();
    this.listeners = new Set();
    this.syncListeners = new Set();
    this.syncStatus = 'idle'; // 'idle' | 'syncing' | 'synced' | 'error'
    this._syncTimer = null;
  }

  _storageKey() {
    return this.userId ? `${STORAGE_PREFIX}${this.userId}` : LEGACY_STORAGE_KEY;
  }

  _emitSync(status, detail = '') {
    this.syncStatus = status;
    this.syncListeners.forEach(fn => fn(status, detail));
  }

  onSyncStatus(fn) {
    this.syncListeners.add(fn);
    return () => this.syncListeners.delete(fn);
  }

  /**
   * Switch active course context for per-course exam builder state.
   */
  setActiveCourse(courseMeta) {
    const cid = courseMeta?.course_id || 'pde';
    this.activeCourseId = cid;
    this.activeCourseMeta = courseMeta || null;
    if (cid !== 'pde') {
      if (!this.state.courseStates || typeof this.state.courseStates !== 'object') {
        this.state.courseStates = {};
      }
      if (!this.state.courseStates[cid]) {
        this.state.courseStates[cid] = {
          paperCounter: 1,
          paperConfig: makeDefaultHeader(1, courseMeta),
          paperItems: [],
          savedPapers: []
        };
      }
    }
    this.listeners.forEach(fn => fn(this.state));
  }

  /**
   * Return the active course's paper-builder slice ({ paperCounter, paperConfig, paperItems, savedPapers }).
   */
  getCourseBuilderState() {
    if (this.activeCourseId === 'pde') {
      return this.state;
    }
    if (!this.state.courseStates) this.state.courseStates = {};
    if (!this.state.courseStates[this.activeCourseId]) {
      this.state.courseStates[this.activeCourseId] = {
        paperCounter: 1,
        paperConfig: makeDefaultHeader(1, this.activeCourseMeta),
        paperItems: [],
        savedPapers: []
      };
    }
    return this.state.courseStates[this.activeCourseId];
  }

  /**
   * Bind store to signed-in Supabase user and hydrate from cloud.
   */
  async bindUser(userId) {
    this.userId = userId;
    const localCached = this._readLocal(this._storageKey()) || this._readLocal(LEGACY_STORAGE_KEY);
    if (localCached) {
      this.state = mergeWithDefaults(localCached);
    } else {
      this.state = defaultState();
    }

    if (!userId) {
      this._emitSync('idle');
      this.listeners.forEach(fn => fn(this.state));
      return;
    }

    this._emitSync('syncing');
    try {
      const cloudRow = await fetchCloudStudyState(userId);
      if (cloudRow) {
        this.state = mergeWithDefaults(cloudRow);
        this._writeLocal();
        this._emitSync('synced');
      } else {
        await saveCloudStudyState(userId, this.state);
        this._writeLocal();
        this._emitSync('synced');
      }
    } catch (err) {
      console.warn('Cloud state hydrate failed, using local cache:', err);
      this._emitSync('error', err?.message || '同步失败');
    }

    this.listeners.forEach(fn => fn(this.state));
  }

  unbindUser() {
    clearTimeout(this._syncTimer);
    this.userId = null;
    this.activeCourseId = 'pde';
    this.activeCourseMeta = null;
    this.state = defaultState();
    this._emitSync('idle');
    this.listeners.forEach(fn => fn(this.state));
  }

  _readLocal(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  _writeLocal() {
    try {
      localStorage.setItem(this._storageKey(), JSON.stringify(this.state));
    } catch (e) {
      console.warn('Failed to write local cache:', e);
    }
  }

  _scheduleCloudSave() {
    if (!this.userId) return;
    clearTimeout(this._syncTimer);
    this._emitSync('syncing');
    const uid = this.userId;
    this._syncTimer = setTimeout(async () => {
      try {
        await saveCloudStudyState(uid, this.state);
        this._emitSync('synced');
      } catch (err) {
        console.warn('Cloud state save failed:', err);
        this._emitSync('error', err?.message || '网络异常');
      }
    }, 650);
  }

  _save() {
    this._writeLocal();
    this._scheduleCloudSave();
    this.listeners.forEach(fn => fn(this.state));
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // --- Wrong Questions (错题库) ---
  isWrong(id) {
    return Boolean(this.state.wrongMap[id]);
  }

  toggleWrong(id) {
    if (this.state.wrongMap[id]) {
      delete this.state.wrongMap[id];
    } else {
      this.state.wrongMap[id] = Date.now();
    }
    this._save();
    return Boolean(this.state.wrongMap[id]);
  }

  getWrongIds() {
    return Object.keys(this.state.wrongMap).sort(
      (a, b) => (this.state.wrongMap[b] || 0) - (this.state.wrongMap[a] || 0)
    );
  }

  // --- Mastered Questions (已掌握) ---
  isMastered(id) {
    return Boolean(this.state.masteredMap[id]);
  }

  toggleMastered(id) {
    if (this.state.masteredMap[id]) {
      delete this.state.masteredMap[id];
    } else {
      this.state.masteredMap[id] = Date.now();
    }
    this._save();
    return Boolean(this.state.masteredMap[id]);
  }

  getMasteredCount() {
    return Object.keys(this.state.masteredMap).length;
  }

  // --- Personal Notes ---
  getNote(id) {
    return this.state.notesMap[id] || '';
  }

  setNote(id, text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) {
      delete this.state.notesMap[id];
    } else {
      this.state.notesMap[id] = trimmed;
    }
    this._save();
  }

  // --- Per-Course Exam Paper Basket (组卷篮) ---
  getPaperItems() {
    return this.getCourseBuilderState().paperItems || [];
  }

  getPaperConfig() {
    return this.getCourseBuilderState().paperConfig;
  }

  getPaperCounter() {
    return this.getCourseBuilderState().paperCounter || 1;
  }

  getSavedPapers() {
    return this.getCourseBuilderState().savedPapers || [];
  }

  isInPaper(id) {
    return this.getPaperItems().some(it => it.id === id);
  }

  toggleInPaper(question) {
    const cs = this.getCourseBuilderState();
    const idx = cs.paperItems.findIndex(it => it.id === question.id);
    if (idx >= 0) {
      cs.paperItems.splice(idx, 1);
      this._save();
      return false;
    } else {
      cs.paperItems.push({
        id: question.id,
        score: Number(question.score) || this._defaultScoreForType(question.question_type),
        typeName: question.question_type || '解答题'
      });
      this._save();
      return true;
    }
  }

  _defaultScoreForType(t) {
    const map = { '简答题': 3, '填空题': 3, '选择题': 3, '解答题': 6, '计算题': 10, '证明题': 10, '综合题': 10 };
    return map[t] || 15;
  }

  setPaperItems(items) {
    const cs = this.getCourseBuilderState();
    cs.paperItems = items.map(it => ({
      id: it.id,
      score: Number(it.score) || 10,
      typeName: it.typeName || '解答题'
    }));
    this._save();
  }

  removeFromPaper(id) {
    const cs = this.getCourseBuilderState();
    cs.paperItems = cs.paperItems.filter(it => it.id !== id);
    this._save();
  }

  updatePaperItemScore(id, score) {
    const cs = this.getCourseBuilderState();
    const item = cs.paperItems.find(it => it.id === id);
    if (item) {
      item.score = Math.max(1, Number(score) || 1);
      this._save();
    }
  }

  movePaperItem(id, direction) {
    const cs = this.getCourseBuilderState();
    const item = cs.paperItems.find(it => it.id === id);
    if (!item) return;
    const sameTypeIndices = [];
    cs.paperItems.forEach((it, idx) => {
      if (it.typeName === item.typeName) sameTypeIndices.push(idx);
    });
    const pos = sameTypeIndices.findIndex(idx => cs.paperItems[idx].id === id);
    const targetPos = pos + direction;
    if (targetPos < 0 || targetPos >= sameTypeIndices.length) return;
    const iA = sameTypeIndices[pos];
    const iB = sameTypeIndices[targetPos];
    const tmp = cs.paperItems[iA];
    cs.paperItems[iA] = cs.paperItems[iB];
    cs.paperItems[iB] = tmp;
    this._save();
  }

  replacePaperItem(oldId, newQuestion) {
    const cs = this.getCourseBuilderState();
    const idx = cs.paperItems.findIndex(it => it.id === oldId);
    if (idx < 0) return;
    cs.paperItems[idx] = {
      id: newQuestion.id,
      score: cs.paperItems[idx].score,
      typeName: cs.paperItems[idx].typeName
    };
    this._save();
  }

  clearPaper() {
    const cs = this.getCourseBuilderState();
    cs.paperItems = [];
    this._save();
  }

  updatePaperConfig(patch) {
    const cs = this.getCourseBuilderState();
    cs.paperConfig = { ...cs.paperConfig, ...patch };
    this._save();
  }

  saveCurrentPaperAndAdvance() {
    const cs = this.getCourseBuilderState();
    if (!cs.paperItems.length) return null;
    const record = {
      uid: `paper_${Date.now()}`,
      seqNum: cs.paperConfig.seqNum || cs.paperCounter,
      createdAt: Date.now(),
      config: { ...cs.paperConfig },
      items: cs.paperItems.map(x => ({ ...x }))
    };
    cs.savedPapers.unshift(record);
    const nextNum = Math.max(cs.paperCounter, record.seqNum) + 1;
    cs.paperCounter = nextNum;
    this._save();
    return record;
  }

  loadSavedPaper(uid) {
    const cs = this.getCourseBuilderState();
    const rec = cs.savedPapers.find(p => p.uid === uid);
    if (!rec) return false;
    cs.paperConfig = { ...rec.config };
    cs.paperItems = rec.items.map(x => ({ ...x }));
    this._save();
    return true;
  }

  deleteSavedPaper(uid) {
    const cs = this.getCourseBuilderState();
    cs.savedPapers = cs.savedPapers.filter(p => p.uid !== uid);
    this._save();
  }

  // --- Per-Account, Per-Scope Seen Release Versions (global + per courseId, Cloud + Local Sync) ---
  getSeenReleaseVersion(scope = 'global') {
    const key = String(scope || 'global').trim() || 'global';
    const meta = this.state?.courseStates?.__meta || {};
    const scopedMap = meta.seenReleases && typeof meta.seenReleases === 'object' ? meta.seenReleases : {};
    if (scopedMap[key]) return String(scopedMap[key]);
    if (key === 'global' && meta.seenReleaseVersion) return String(meta.seenReleaseVersion);
    if (!this.userId) return '';
    try {
      const scopedLocal = localStorage.getItem(`ouc_pde_seen_release_${this.userId}_${key}`);
      if (scopedLocal) return scopedLocal;
      if (key === 'global') {
        return localStorage.getItem(`ouc_pde_seen_release_${this.userId}`) || '';
      }
      return '';
    } catch {
      return '';
    }
  }

  setSeenReleaseVersion(version, scope = 'global') {
    const ver = String(version || '').trim();
    const key = String(scope || 'global').trim() || 'global';
    if (!ver) return;
    if (!this.state.courseStates || typeof this.state.courseStates !== 'object') {
      this.state.courseStates = {};
    }
    if (!this.state.courseStates.__meta || typeof this.state.courseStates.__meta !== 'object') {
      this.state.courseStates.__meta = {};
    }
    if (
      !this.state.courseStates.__meta.seenReleases ||
      typeof this.state.courseStates.__meta.seenReleases !== 'object'
    ) {
      this.state.courseStates.__meta.seenReleases = {};
    }
    this.state.courseStates.__meta.seenReleases[key] = ver;
    if (key === 'global') {
      this.state.courseStates.__meta.seenReleaseVersion = ver;
    }
    if (this.userId) {
      try {
        localStorage.setItem(`ouc_pde_seen_release_${this.userId}_${key}`, ver);
        if (key === 'global') {
          localStorage.setItem(`ouc_pde_seen_release_${this.userId}`, ver);
        }
      } catch {
        // ignore storage errors
      }
    }
    this._save();
  }

  exportBackupJSON() {
    return JSON.stringify(this.state, null, 2);
  }

  importBackupJSON(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid backup format');
    this.state = mergeWithDefaults(parsed);
    this._save();
  }
}

export const store = new StudyStore();
