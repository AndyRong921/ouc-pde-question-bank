/**
 * Hybrid Cloud (Supabase PostgreSQL) + LocalStorage-cached study state manager:
 * - Wrong / hard questions bank (错题库) with timestamps
 * - Mastered questions tracking (已掌握)
 * - Personal notes per question (个人笔记)
 * - Active Exam Paper Builder state (组卷篮 + 卷头配置)
 * - Auto-incrementing mock exam counter (模拟试卷（一）、（二）、（三）...)
 * - Saved mock exams history (历史组卷记录)
 *
 * Syncs automatically to `public.user_study_state` per signed-in @stu.ouc.edu.cn account!
 */

import { toChineseNumber } from './latexGenerator.js';
import { fetchCloudStudyState, saveCloudStudyState } from './supabaseClient.js';

const STORAGE_PREFIX = 'ouc_pde_qbank_state_v2_';
const LEGACY_STORAGE_KEY = 'ouc_pde_qbank_state_v1';

export function makeDefaultHeader(seqNum = 1) {
  const cn = toChineseNumber(seqNum);
  return {
    seqNum,
    title: `中国海洋大学全日制本科课程期末考试模拟试卷（${cn}）`,
    year: '2026',
    semester: '秋',
    subject: '数学物理方程',
    college: '海德学院',
    paperType: `模拟（${cn}）`,
    author: '方钟波',
    reviewer: '',
    stationery: '无',
    answerBadge: true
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
    savedPapers: []
  };
}

function mergeWithDefaults(partial) {
  const base = defaultState();
  const counter = Number(partial?.paperCounter || partial?.paper_counter || 1);
  const rawCfg = partial?.paperConfig || partial?.paper_config || {};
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
      : []
  };
}

function hasAnyUserData(s) {
  return (
    Object.keys(s.wrongMap || {}).length > 0 ||
    Object.keys(s.masteredMap || {}).length > 0 ||
    Object.keys(s.notesMap || {}).length > 0 ||
    (s.paperItems || []).length > 0 ||
    (s.savedPapers || []).length > 0
  );
}

class StudyStore {
  constructor() {
    this.userId = null;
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
   * Bind store to signed-in Supabase user and hydrate from cloud (merging any legacy local cache on first login).
   */
  async bindUser(userId) {
    this.userId = userId;
    // Load local cache first for snappy render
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
        // First time this account logs in: push local progress (if any) or initialize cloud row
        if (hasAnyUserData(this.state)) {
          await saveCloudStudyState(userId, this.state);
        } else {
          await saveCloudStudyState(userId, this.state);
        }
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

  // --- Exam Paper Basket (组卷篮) ---
  isInPaper(id) {
    return this.state.paperItems.some(it => it.id === id);
  }

  toggleInPaper(question) {
    const idx = this.state.paperItems.findIndex(it => it.id === question.id);
    if (idx >= 0) {
      this.state.paperItems.splice(idx, 1);
      this._save();
      return false;
    } else {
      this.state.paperItems.push({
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
    return map[t] || 10;
  }

  setPaperItems(items) {
    this.state.paperItems = items.map(it => ({
      id: it.id,
      score: Number(it.score) || 10,
      typeName: it.typeName || '解答题'
    }));
    this._save();
  }

  removeFromPaper(id) {
    this.state.paperItems = this.state.paperItems.filter(it => it.id !== id);
    this._save();
  }

  updatePaperItemScore(id, score) {
    const item = this.state.paperItems.find(it => it.id === id);
    if (item) {
      item.score = Math.max(1, Number(score) || 1);
      this._save();
    }
  }

  movePaperItem(id, direction) {
    const item = this.state.paperItems.find(it => it.id === id);
    if (!item) return;
    const sameTypeIndices = [];
    this.state.paperItems.forEach((it, idx) => {
      if (it.typeName === item.typeName) sameTypeIndices.push(idx);
    });
    const pos = sameTypeIndices.findIndex(idx => this.state.paperItems[idx].id === id);
    const targetPos = pos + direction;
    if (targetPos < 0 || targetPos >= sameTypeIndices.length) return;
    const iA = sameTypeIndices[pos];
    const iB = sameTypeIndices[targetPos];
    const tmp = this.state.paperItems[iA];
    this.state.paperItems[iA] = this.state.paperItems[iB];
    this.state.paperItems[iB] = tmp;
    this._save();
  }

  replacePaperItem(oldId, newQuestion) {
    const idx = this.state.paperItems.findIndex(it => it.id === oldId);
    if (idx < 0) return;
    this.state.paperItems[idx] = {
      id: newQuestion.id,
      score: this.state.paperItems[idx].score,
      typeName: this.state.paperItems[idx].typeName
    };
    this._save();
  }

  clearPaper() {
    this.state.paperItems = [];
    this._save();
  }

  updatePaperConfig(patch) {
    this.state.paperConfig = { ...this.state.paperConfig, ...patch };
    this._save();
  }

  saveCurrentPaperAndAdvance() {
    if (!this.state.paperItems.length) return null;
    const record = {
      uid: `paper_${Date.now()}`,
      seqNum: this.state.paperConfig.seqNum || this.state.paperCounter,
      createdAt: Date.now(),
      config: { ...this.state.paperConfig },
      items: this.state.paperItems.map(x => ({ ...x }))
    };
    this.state.savedPapers.unshift(record);
    const nextNum = Math.max(this.state.paperCounter, record.seqNum) + 1;
    this.state.paperCounter = nextNum;
    this._save();
    return record;
  }

  loadSavedPaper(uid) {
    const rec = this.state.savedPapers.find(p => p.uid === uid);
    if (!rec) return false;
    this.state.paperConfig = { ...rec.config };
    this.state.paperItems = rec.items.map(x => ({ ...x }));
    this._save();
    return true;
  }

  deleteSavedPaper(uid) {
    this.state.savedPapers = this.state.savedPapers.filter(p => p.uid !== uid);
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
