/**
 * Supabase client, @stu.ouc.edu.cn email verification helpers,
 * RLS-protected question bank loader, and per-user cloud sync API.
 */

export const SUPABASE_URL = 'https://qqbmjyumhixogbbandzc.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_56kK-c9Rv4k9GfDPEixsBg_vdLJU58m';
export const ALLOWED_DOMAIN = 'stu.ouc.edu.cn';

const OUC_EMAIL_REGEX = /^[a-z0-9._%+-]+@stu\.ouc\.edu\.cn$/i;

let _client = null;

export function getSupabase() {
  if (_client) return _client;
  if (!window.supabase || !window.supabase.createClient) {
    throw new Error('Supabase SDK 未加载，请刷新页面重试');
  }
  _client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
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
 * Fetch all 29 exam papers and 388 questions from RLS-protected Supabase tables.
 * Fails automatically if the user is not authenticated with an @stu.ouc.edu.cn account.
 */
export async function fetchProtectedQuestionBank() {
  const sb = getSupabase();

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

  return {
    papers: Array.from(byPaper.values())
  };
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
