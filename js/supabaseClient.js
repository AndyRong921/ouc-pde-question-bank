/**
 * Supabase client, @stu.ouc.edu.cn email verification helpers,
 * multi-course catalog loader, RLS-protected open-course cache (IndexedDB),
 * session-only password-gated course loader (via `course-gate` Edge Function, volatile RAM only),
 * and per-user cloud sync API.
 */

export const SUPABASE_URL = 'https://qqbmjyumhixogbbandzc.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_56kK-c9Rv4k9GfDPEixsBg_vdLJU58m';
export const ALLOWED_DOMAIN = 'stu.ouc.edu.cn';

const OUC_EMAIL_REGEX = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@stu\.ouc\.edu\.cn$/i;
const OUC_STUDENT_ID_EMAIL_REGEX = /^\d+@stu\.ouc\.edu\.cn$/i;
const REMEMBER_PREF_KEY = 'ouc_pde_keep_signed_in';

export const STUDENT_ID_EMAIL_ERROR =
  '根据中国海洋大学网信中心规定，学号邮箱无法收到校外邮件，请使用别名邮箱';
export const INVALID_EMAIL_FORMAT_ERROR =
  '邮箱填写有误，请填写正确有效的海大别名邮箱（@stu.ouc.edu.cn）。';
export const EMAIL_SEND_FAILED_ERROR =
  '邮件未能发出，邮箱填写有误或该邮箱不存在，请填写正确有效的邮箱（海大别名邮箱 @stu.ouc.edu.cn）。';

let _client = null;

// Strictly in-memory store for password-gated courses (NEVER persisted to IndexedDB/localStorage/sessionStorage!)
// Wiped automatically on page reload or sign-out so password must be re-entered each session.
const _unlockedCourseMemory = new Map(); // courseId -> { password, course, papers, topWrong, version }

export function getUnlockedCourseFromMemory(courseId) {
  return _unlockedCourseMemory.get(courseId) || null;
}

export function clearUnlockedCourseMemory() {
  _unlockedCourseMemory.clear();
}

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
 * - When unchecked (e.g. library/shared PC): stores session in sessionStorage only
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
  const s = String(email || '').trim().toLowerCase();
  if (!OUC_EMAIL_REGEX.test(s)) return false;
  const localPart = s.split('@')[0] || '';
  if (localPart.includes('..')) return false;
  return true;
}

export function isStudentIdOucEmail(email) {
  return OUC_STUDENT_ID_EMAIL_REGEX.test(String(email || '').trim().toLowerCase());
}

export function getAppRedirectUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

/**
 * Translate common Supabase Auth errors into clear Chinese hints.
 * Strictly distinguishes student-ID emails (OUC network policy) from mistyped/undeliverable emails.
 */
export function formatAuthError(err, { isEmailSend = false } = {}) {
  if (!err) return isEmailSend ? EMAIL_SEND_FAILED_ERROR : '发生未知错误，请稍后重试';
  const msg = String(err.message || err.error_description || err);
  const code = String(err.code || '').toLowerCase();

  // 1. OUC Student-ID email (kept strictly separate!)
  if (msg.includes('学号邮箱') || msg.includes('网信中心')) {
    return STUDENT_ID_EMAIL_ERROR;
  }

  // 2. Non-OUC domain
  if (msg.includes('仅支持中国海洋大学') || msg.includes('stu.ouc.edu.cn')) {
    return INVALID_EMAIL_FORMAT_ERROR;
  }

  // 3. Rate limiting (not an invalid email)
  if (
    /rate limit|too many requests|over_email_send_rate_limit|can only request this after/i.test(msg) ||
    code === 'over_email_send_rate_limit'
  ) {
    return '邮件发送过于频繁，请稍等片刻后再试；已注册同学请直接使用「密码登录」。';
  }

  // 4. Standard login / OTP / password errors
  if (/invalid login credentials/i.test(msg)) {
    return '邮箱或密码错误，请检查后重试（未注册请先切换至「邮箱注册」）。';
  }
  if (/email not confirmed/i.test(msg)) {
    return '该邮箱尚未完成验证，请查收海大校园邮箱中的验证码或确认链接（若从未收到邮件，请核对邮箱是否拼写有误）。';
  }
  if (/user already registered/i.test(msg)) {
    return '该海大邮箱已经注册过账号，请直接切换至「密码登录」或「免密登录」。';
  }
  if (/token has expired|otp_expired|invalid token|one-time token not found/i.test(msg)) {
    return '验证码无效或已过期，请重新获取验证码后再试。';
  }
  if (/password should be at least/i.test(msg)) {
    return '密码长度至少需要 6 位字符。';
  }
  if (/new password should be different/i.test(msg)) {
    return '新密码不能与旧密码相同，请更换其他密码。';
  }

  // 5. Network offline
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return '网络连接异常，请检查网络后重试。';
  }

  // 6. Any email validation, SMTP rejection, bounce, or mail-sending failure
  if (
    isEmailSend ||
    code === 'email_address_invalid' ||
    code === 'unexpected_failure' ||
    /error sending|unable to validate email|invalid email|email.*invalid|smtp|550|553|554|bounce|rejected|mailbox|recipient|user unknown|failed to send|not sent|mail/i.test(
      msg
    )
  ) {
    return EMAIL_SEND_FAILED_ERROR;
  }

  return msg;
}

/**
 * Query server-side Resend webhook delivery status for the active email attempt.
 * Returns { status: 'delivered' | 'bounced' | 'failed' | 'delayed', reason, event_at } or null.
 */
export async function checkEmailDeliveryStatus(email, sinceIso) {
  try {
    const sb = getSupabase();
    const { data, error } = await sb.rpc('check_email_delivery_status', {
      p_email: String(email || '').trim().toLowerCase(),
      p_since: sinceIso || new Date(Date.now() - 5 * 60 * 1000).toISOString()
    });
    if (error || !Array.isArray(data) || !data.length) return null;
    return data[0] || null;
  } catch {
    return null;
  }
}

/**
 * Zero-dependency IndexedDB key-value helper for caching OPEN courses (e.g. PDE)
 * without hitting localStorage's 5 MB quota on iOS Safari.
 * Password-gated courses NEVER touch IndexedDB.
 */
const CACHE_DB_NAME = 'ouc_pde_bank_cache_db';
const CACHE_STORE_NAME = 'kv';

function cacheKeyForCourse(courseId) {
  return courseId === 'pde' ? 'question_bank_v1' : `question_bank_v1_${courseId}`;
}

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

async function readBankCache(courseId = 'pde') {
  try {
    const db = await openCacheDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).get(cacheKeyForCourse(courseId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeBankCache(courseId, entry) {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).put(entry, cacheKeyForCourse(courseId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Gracefully skip cache write in private browsing / restricted environments
  }
}

export async function clearBankCache(courseId = 'pde') {
  try {
    const db = await openCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).delete(cacheKeyForCourse(courseId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

const FALLBACK_PDE_COURSE = {
  course_id: 'pde',
  name: '数学物理方程',
  subtitle: '海德学院 · 2007–2024 全套真题 · 智能组卷与 LaTeX 排版',
  is_default: true,
  requires_password: false,
  bilingual: false,
  exam_language: 'zh',
  default_exam_config: {
    year: '2026',
    semester: '秋',
    subject: '数学物理方程',
    college: '海德学院',
    paperType: '模拟（一）',
    author: '方钟波',
    reviewer: '',
    stationery: '无',
    answerBadge: true
  },
  type_order: ['简答题', '解答题', '计算题', '证明题', '综合题'],
  default_type_quotas: { '简答题': 3, '解答题': 5, '计算题': 2, '证明题': 2, '综合题': 2 },
  sort_order: 1
};

/**
 * Fetch available courses list from `public.courses` (metadata only, zero secrets).
 */
export async function fetchCourseCatalog() {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('courses')
    .select('course_id, name, subtitle, is_default, requires_password, bilingual, exam_language, default_exam_config, type_order, default_type_quotas, sort_order')
    .order('sort_order', { ascending: true });

  if (error || !Array.isArray(data) || !data.length) {
    console.warn('Course catalog fallback to default PDE:', error);
    return [FALLBACK_PDE_COURSE];
  }
  return data;
}

/**
 * Fetch an OPEN (requires_password = false) course's question bank from RLS-protected
 * Supabase tables using lightweight `bank_meta` version check + IndexedDB caching.
 */
export async function fetchProtectedQuestionBank({ courseId = 'pde', forceRefresh = false } = {}) {
  const sb = getSupabase();

  // Step 1: Tiny ~100-byte version check (also enforces @stu.ouc.edu.cn RLS)
  let remoteVersion = null;
  try {
    const metaId = courseId === 'pde' ? 'default' : courseId;
    const { data: meta, error: metaErr } = await sb
      .from('bank_meta')
      .select('version, paper_count, question_count')
      .eq('id', metaId)
      .maybeSingle();
    if (!metaErr && meta?.version) {
      remoteVersion = String(meta.version);
    }
  } catch {
    // Fall back to direct full fetch
  }

  // Step 2: Serve straight from IndexedDB if version matches
  if (!forceRefresh && remoteVersion) {
    const cached = await readBankCache(courseId);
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

  // Step 3: Cache miss or bank updated -> fetch full open course bank cleanly
  const [papersRes, questionsRes] = await Promise.all([
    sb
      .from('exam_papers')
      .select('paper_id, course_id, year, semester, variant, college, paper_title, source_exam_file, source_answer_file')
      .eq('course_id', courseId)
      .order('year', { ascending: false })
      .order('variant', { ascending: true }),
    sb
      .from('exam_questions')
      .select('id, paper_id, course_id, section_index, section_label, raw_section_title, question_type, question_mode, question_number, score, stem, stem_zh, answer, answer_zh, answer_source, answer_note, chapter, knowledge_points, figures, appendix')
      .eq('course_id', courseId)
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
    await writeBankCache(courseId, { version: remoteVersion, papers, savedAt: Date.now() });
  }

  return {
    papers,
    fromCache: false,
    version: remoteVersion
  };
}

/**
 * Fetch the set of password-gated course IDs that the current student has already
 * permanently unlocked on this account (so they never need to enter the password twice).
 */
export async function fetchMyUnlockedCourseIds() {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('user_course_unlocks')
    .select('course_id');
  if (error) {
    console.warn('Could not load unlocked course list:', error);
    return new Set();
  }
  return new Set((data || []).map(r => r.course_id).filter(Boolean));
}

/**
 * Unlock and load a password-gated course strictly via the server-side `course-gate`
 * Edge Function. Once a student verifies the password once, the server persists their
 * unlock in `user_course_unlocks` so future visits/logins load automatically with password=''.
 * Course content itself stays volatile in client JS RAM (never persisted to localStorage/IndexedDB).
 */
export async function unlockPasswordCourse(courseId, password = '') {
  const sb = getSupabase();
  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) {
    throw new Error('请先登录海大学生邮箱账号');
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/course-gate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify({
      course_id: courseId,
      password: String(password || ''),
      action: 'unlock'
    })
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.ok) {
    const err = new Error(body?.error || `课程解锁失败（HTTP ${res.status}）`);
    if (body?.needsPassword) err.needsPassword = true;
    throw err;
  }

  const record = {
    password: String(password || ''),
    unlockedPermanently: Boolean(body.unlockedPermanently),
    course: body.course,
    papers: body.papers || [],
    topWrong: body.topWrong || [],
    notesBundle: body.notesBundle || null,
    courseChangelog: body.courseChangelog || null,
    version: body.version || null
  };
  _unlockedCourseMemory.set(courseId, record);
  return record;
}

/**
 * Fetch strictly anonymous campus-wide Top Wrong Questions leaderboard for the active course.
 */
export async function fetchTopWrongQuestions(limit = 20, courseId = 'pde', requiresPassword = false) {
  const sb = getSupabase();

  if (requiresPassword) {
    const mem = _unlockedCourseMemory.get(courseId);
    if (!mem) return [];
    const { data: sessionData } = await sb.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) return [];

    const res = await fetch(`${SUPABASE_URL}/functions/v1/course-gate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        course_id: courseId,
        password: mem.password,
        action: 'top_wrong'
      })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body?.ok) throw new Error(body?.error || '榜单刷新失败');
    mem.topWrong = body.topWrong || [];
    return mem.topWrong.slice(0, limit);
  }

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
    .select('wrong_map, mastered_map, notes_map, paper_counter, paper_config, paper_items, saved_papers, course_states, updated_at')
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
    saved_papers: state.savedPapers || [],
    course_states: state.courseStates || {}
  };
  const { error } = await sb
    .from('user_study_state')
    .upsert(payload, { onConflict: 'user_id' });
  if (error) throw error;
}


/**
 * Ensure and fetch the current authenticated student's profile (nickname + seq_no + is_admin + course_study_seconds).
 * Default nickname is automatically assigned on server as "小七仔001", "小七仔002", ...
 */
export async function fetchMyUserProfile() {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('ensure_my_profile');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row || { nickname: '小七仔', seq_no: null, is_admin: false, course_study_seconds: {}, updated_at: null };
}

/**
 * Record active webpage study duration in seconds strictly for the active course (server-clamped).
 */
export async function recordStudyTime(courseId = 'pde', deltaSeconds = 0, { keepalive = false } = {}) {
  const delta = Math.max(0, Math.min(180, Math.floor(Number(deltaSeconds) || 0)));
  if (delta <= 0) return null;
  const cid = String(courseId || 'pde').trim() || 'pde';
  const sb = getSupabase();

  if (keepalive) {
    try {
      const { data: sessionData } = await sb.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) return null;
      await fetch(`${SUPABASE_URL}/rest/v1/rpc/record_study_time`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({ p_course_id: cid, p_delta_seconds: delta })
      });
    } catch {
      // Best-effort flush on page hide
    }
    return null;
  }

  const { data, error } = await sb.rpc('record_study_time', {
    p_course_id: cid,
    p_delta_seconds: delta
  });
  if (error) throw error;
  return Number(data) || 0;
}

/**
 * Update the current student's display nickname (1-20 chars, no email / @ allowed).
 */
export async function updateMyNickname(newNickname) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('update_my_nickname', {
    p_nickname: String(newNickname || '').trim()
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row;
}

/**
 * Fetch live dynamic Study Leaderboard for the active course.
 * Supports sortBy: 'progress' (刷题进度) | 'duration' (在线学习时长).
 * Returns ONLY anonymized rank + nickname + is_admin + mastered_count + total_questions + study_seconds + is_me (NEVER emails).
 */
export async function fetchStudyLeaderboard(courseId = 'pde', limit = 100, sortBy = 'progress') {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('get_study_leaderboard', {
    p_course_id: courseId || 'pde',
    p_limit: limit,
    p_sort_by: sortBy === 'duration' ? 'duration' : 'progress'
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Fetch campus Shared Exam Papers Library for the active course (NEVER exposes emails or user IDs).
 */
export async function fetchSharedPapers(courseId = 'pde', sort = 'newest', limit = 100) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('get_shared_papers', {
    p_course_id: courseId || 'pde',
    p_sort: sort || 'newest',
    p_limit: limit
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Publish a student-composed exam paper into the course's Shared Exam Papers Library.
 */
export async function publishSharedPaper({
  courseId = 'pde',
  title,
  description = '',
  paperConfig = {},
  paperItems = [],
  initialDownloads = 1
}) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('publish_shared_paper', {
    p_course_id: courseId || 'pde',
    p_title: String(title || '').trim(),
    p_description: String(description || '').trim(),
    p_paper_config: paperConfig || {},
    p_paper_items: Array.isArray(paperItems) ? paperItems : [],
    p_initial_downloads: Number(initialDownloads) ? 1 : 0
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row;
}

/**
 * Toggle like on a shared paper (1 like per user, atomic server update).
 */
export async function toggleSharedPaperLike(paperId) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('toggle_shared_paper_like', {
    p_paper_id: paperId
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row || { liked: false, like_count: 0 };
}

/**
 * Atomically increment a shared paper's download counter when a user downloads its PDF.
 */
export async function incrementSharedPaperDownload(paperId) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('increment_shared_paper_download', {
    p_paper_id: paperId
  });
  if (error) throw error;
  return Number(data) || 0;
}

/**
 * Delete own (or admin-moderated) shared paper from the library.
 */
export async function deleteSharedPaper(paperId) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc('delete_shared_paper', {
    p_paper_id: paperId
  });
  if (error) throw error;
  return Boolean(data);
}
