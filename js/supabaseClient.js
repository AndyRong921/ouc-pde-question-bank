/**
 * Supabase client, @stu.ouc.edu.cn email verification helpers,
 * RLS-protected question bank loader, and per-user cloud sync API.
 */

export const SUPABASE_URL = 'https://qqbmjyumhixogbbandzc.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_56kK-c9Rv4k9GfDPEixsBg_vdLJU58m';
export const ALLOWED_DOMAIN = 'stu.ouc.edu.cn';

const OUC_EMAIL_REGEX = /^[a-z0-9._%+-]+@stu\.ouc\.edu\.cn$/i;
const REMEMBER_PREF_KEY = 'ouc_pde_keep_signed_in';

let _client = null;

/**
 * Returns whether "Keep signed in" is enabled (defaults to true).
 */
export function getKeepSignedInPref() {
  try {
    const val = localStorage.getItem(REMEMBER_PREF_KEY);
    return val === null ? true : val === '1';
  } catch {
    return true;
  }
}

export function setKeepSignedInPref(enabled) {
  try {
    localStorage.setItem(REMEMBER_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

/**
 * Dynamic auth storage adapter:
 * - When "Keep signed in" is checked (default): persists refresh session in localStorage
 *   so the student stays logged in across browser/phone restarts automatically.
 * - When unchecked (e.g. library/shared PC): stores session in sessionStorage only,
 *   automatically clearing when the browser tab closes.
 */
const dynamicAuthStorage = {
  getItem(key) {
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      if (getKeepSignedInPref()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors
    }
  },
  removeItem(key) {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
};

export function getSupabase() {
  if (_client) return _client;
  if (!window.supabase || !window.supabase.createClient) {
    throw new Error('Supabase SDK 未加载，请刷新页面重试');
  }
  _client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storage: dynamicAuthStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
  return _client;
}

/**
 * Normalize input: accepts either prefix ("rzj") or full email ("rzj@stu.ouc.edu.cn").
 */
export function normalizeOucEmail(rawInput) {
  const s = String(rawInput || '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('@')) return s;
  return `${s}@${ALLOWED_DOMAIN}`;
}

export function isValidOucEmail(email) {
  return OUC_EMAIL_REGEX.test(String(email || '').trim().toLowerCase());
}

export function getAppRedirectUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

/**
 * Translate common Supabase Auth errors into clear Chinese hints.
 */
export function formatAuthError(err) {
  if (!err) return '发生未知错误，请稍后重试';
  const msg = String(err.message || err.error_description || err);
  if (msg.includes('仅支持中国海洋大学') || msg.includes('stu.ouc.edu.cn')) {
    return '仅限中国海洋大学学生邮箱（@stu.ouc.edu.cn）注册使用！';
  }
  if (/invalid login credentials/i.test(msg)) {
    return '邮箱或密码错误，请检查后重试（未注册请先切换至「邮箱注册」）。';
  }
  if (/email not confirmed/i.test(msg)) {
    return '该邮箱尚未完成验证，请查收海大校园邮箱中的验证码或确认链接。';
  }
  if (/user already registered/i.test(msg)) {
    return '该海大邮箱已经注册过账号，请直接切换至「密码登录」或「免密登录」。';
  }
  if (/rate limit|too many requests|over_email_send_rate_limit/i.test(msg)) {
    return '邮件发送过于频繁（免费默认发信每小时限额较低），请稍后再试；已注册同学请直接使用「密码登录」。';
  }
  if (/token has expired|otp_expired|invalid token/i.test(msg)) {
    return '验证码无效或已过期，请重新获取验证码后再试。';
  }
  if (/password should be at least/i.test(msg)) {
    return '密码长度至少需要 6 位字符。';
  }
  return msg;
}

/**
 * Tiny zero-dependency IndexedDB key-value helper for caching the 402-question bank
 * without hitting localStorage's 5 MB quota on iOS Safari.
 */
const CACHE_DB_NAME = 'ouc_pde_bank_cache_db';
const CACHE_STORE_NAME = 'kv';
const BANK_CACHE_KEY = 'question_bank_v1';

function openCacheDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(CACHE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
        db.createObjectStore(CACHE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readBankCache() {
  try {
    const db = await openCacheDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).get(BANK_CACHE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeBankCache(entry) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).put(entry, BANK_CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Gracefully skip cache write in private browsing / restricted environments
  }
}

export async function clearBankCache() {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).delete(BANK_CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

/**
 * Fetch all exam papers and questions from RLS-protected Supabase tables
 * using lightweight version checking (`public.bank_meta`) + IndexedDB caching.
 * Saves >95% Supabase egress bandwidth while auto-refreshing immediately whenever
 * maintainers add or edit any paper/question.
 */
export async function fetchProtectedQuestionBank({ forceRefresh = false } = {}) {
  const sb = getSupabase();

  // Step 1: Tiny ~100-byte version check (also enforces @stu.ouc.edu.cn RLS)
  let remoteVersion = null;
  try {
    const { data: meta, error: metaErr } = await sb
      .from('bank_meta')
      .select('version, paper_count, question_count')
      .eq('id', 'default')
      .maybeSingle();
    if (!metaErr && meta?.version) {
      remoteVersion = String(meta.version);
    }
  } catch {
    // Fall back to direct full fetch if bank_meta check fails
  }

  // Step 2: Serve straight from IndexedDB if version matches
  if (!forceRefresh && remoteVersion) {
    const cached = await readBankCache();
    if (
      cached &&
      cached.version === remoteVersion &&
      Array.isArray(cached.papers) &&
      cached.papers.length > 0
    ) {
      return {
        papers: cached.papers,
        fromCache: true,
        version: remoteVersion
      };
    }
  }

  // Step 3: Cache miss or bank updated -> fetch full bank cleanly
  const [papersRes, questionsRes] = await Promise.all([
    sb
      .from('exam_papers')
      .select('paper_id, year, semester, variant, college, paper_title, source_exam_file, source_answer_file')
      .order('year', { ascending: false })
      .order('variant', { ascending: true }),
    sb
      .from('exam_questions')
      .select('id, paper_id, section_index, section_label, raw_section_title, question_type, question_number, score, stem, answer, answer_source, answer_note, chapter, knowledge_points')
      .order('paper_id', { ascending: false })
      .order('section_index', { ascending: true })
      .order('question_number', { ascending: true })
      .range(0, 999)
  ]);

  if (papersRes.error) throw new Error(`题库试卷加载失败：${papersRes.error.message}`);
  if (questionsRes.error) throw new Error(`题库试题加载失败：${questionsRes.error.message}`);

  const byPaper = new Map();
  (papersRes.data || []).forEach(p => {
    byPaper.set(p.paper_id, { ...p, questions: [] });
  });
  (questionsRes.data || []).forEach(q => {
    const parent = byPaper.get(q.paper_id);
    if (parent) parent.questions.push(q);
  });

  const papers = Array.from(byPaper.values());
  if (remoteVersion && papers.length > 0) {
    await writeBankCache({ version: remoteVersion, papers, savedAt: Date.now() });
  }

  return {
    papers,
    fromCache: false,
    version: remoteVersion
  };
}

/**
 * Fetch strictly anonymous campus-wide Top Wrong Questions leaderboard (O(1) indexed table).
 */
export async function fetchTopWrongQuestions(limit = 20) {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('question_wrong_stats')
    .select('question_id, wrong_count, updated_at')
    .gt('wrong_count', 0)
    .order('wrong_count', { ascending: false })
    .order('question_id', { ascending: true })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

/**
 * Fetch current student's cloud study state row.
 */
export async function fetchCloudStudyState(userId) {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('user_study_state')
    .select('wrong_map, mastered_map, notes_map, paper_counter, paper_config, paper_items, saved_papers, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Upsert current student's cloud study state row.
 */
export async function saveCloudStudyState(userId, state) {
  const sb = getSupabase();
  const payload = {
    user_id: userId,
    wrong_map: state.wrongMap || {},
    mastered_map: state.masteredMap || {},
    notes_map: state.notesMap || {},
    paper_counter: Number(state.paperCounter) || 1,
    paper_config: state.paperConfig || {},
    paper_items: state.paperItems || [],
    saved_papers: state.savedPapers || []
  };
  const { error } = await sb
    .from('user_study_state')
    .upsert(payload, { onConflict: 'user_id' });
  if (error) throw error;
}
