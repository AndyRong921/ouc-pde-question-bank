/**
 * Scoped Release Changelog & Forced-Read Announcement Engine (分题库独立更新公告 + 全站共同更新)
 *
 * 规则：
 * 1. GLOBAL_RELEASE（共同更新）：所有课程题库都会提醒，每个账号手动关闭一次后全站不再重复弹出。
 * 2. 题库专属更新：
 *    - 公开课程（如 pde）维护在 COURSE_RELEASES[courseId] 中，仅在对应题库内提醒，绝不串台；
 *    - 密码受保护课程的专属更新由服务端按课程返回（remoteCourseChangelog），同样仅在该题库内提醒。
 */

import { escapeHtml } from './mathRenderer.js?v=20261230a';

export const GLOBAL_RELEASE = {
  version: '2026.12.30-g1',
  date: '2026-12-30',
  title: '全站共同更新',
  subtitle: '以下交互体验升级适用于所有课程题库：',
  highlights: [
    {
      tag: '分级筛选',
      title: '「按试卷筛选」全新升级为分级折叠子文件夹 + 精简标题',
      desc: '不再一次性下拉平铺全部试卷：《数学物理方程》按年份折叠分目录（支持一键看整年或展开选 A/B 卷与学院）；外方课程按「期末与模拟 / 阶段测试 / Assignment / Tutorial」分类折叠，小标题全面精简，一眼锁定目标试卷。'
    },
    {
      tag: '标签单删',
      title: '顶部已选筛选条件与 # 知识点支持叠加筛选与逐个点击「×」单独移除',
      desc: '在题目上点击 # 知识点标签可叠加加入筛选，顶部已选条件栏的每一项（包括单个 # 知识点、试卷、题型、题类等）均支持点击「×」单独去掉，不再需要每次「重置全部」。'
    }
  ]
};

export const GLOBAL_HISTORY = [
  {
    version: '2026.12.29-r4',
    date: '2026-12-29',
    items: [
      '新增「用户中心」、8 级「刷题境界」称号（100% 解锁「大道至简」）与自定义昵称。',
      '新增各课程独立双榜排行（刷题进度榜 + 在线时长榜）与独立「共享试卷库」。',
      '新增「个人笔记」双排版直出 PDF、「浅绿护眼模式」与交互式知识点思维导图。'
    ]
  },
  {
    version: '2026.12.28',
    date: '2026-12-28',
    items: [
      '新增随屏幕上下滑动可拖动的悬浮「试题篮」，随时查看与移出已选题目。',
      '新增纯学号邮箱注册拦截提醒（按海大网信中心规定提示使用别名邮箱）与无效/退信邮箱实时提醒。'
    ]
  },
  {
    version: '2026.12.27',
    date: '2026-12-27',
    items: [
      '上线深色护眼模式、各课程匿名高频错题榜 Top 20 与题库本地版本号缓存秒开。',
      '支持手机端自适应底部导航与滑动筛选抽屉，支持勾选「保持登录状态」。'
    ]
  }
];

// Public open-course-specific changelogs ONLY (protected courses load their own changelog from server)
export const COURSE_RELEASES = {
  pde: {
    latest: {
      version: '2026.12.30-p1',
      date: '2026-12-30',
      title: '《数学物理方程》题库专属更新',
      subtitle: '仅针对《数学物理方程》题库的真题扩充与勘误（不影响其他课程）：',
      highlights: [
        {
          tag: '新增真题',
          title: '新增 2022 秋 A/B 卷与 2023 秋 A 卷（数学科学学院，共 3 套 · 44 题）',
          desc: '全库已扩充至 33 套历年真题（446 道），所有「见教材/见某章」略解均已按课堂笔记风格补全完整规范推导，并修正原参考答案中的多处公式笔误。'
        },
        {
          tag: '年份目录',
          title: '按年份建立折叠子文件夹，清晰区分海德与数院试卷',
          desc: '在左侧「按试卷筛选」点击对应年份即可展开查看当年各套 A/B 卷（如 2022 年含海德 A/B 与数院 A/B 共 4 套），支持一键筛选整年真题。'
        }
      ]
    },
    history: [
      {
        version: '2026.12.29-r4',
        date: '2026-12-29',
        items: [
          '上线《数学物理方程》三线表知识点总结与按章切割完整笔记 PDF。',
          '收录 2007–2024 共 30 套真题并对齐课堂笔记解题风格。'
        ]
      }
    ]
  }
};

export function resolveCourseChangelog(courseId, remoteCourseChangelog = null) {
  const cid = String(courseId || 'pde').trim() || 'pde';
  const courseSpec =
    remoteCourseChangelog && typeof remoteCourseChangelog === 'object' && remoteCourseChangelog.latest
      ? remoteCourseChangelog
      : (COURSE_RELEASES[cid] || null);
  return {
    courseId: cid,
    globalLatest: GLOBAL_RELEASE,
    courseLatest: courseSpec?.latest || null,
    courseHistory: Array.isArray(courseSpec?.history) ? courseSpec.history : [],
    globalHistory: GLOBAL_HISTORY
  };
}

export function getUnreadReleaseStatus(store, courseId, remoteCourseChangelog = null) {
  const resolved = resolveCourseChangelog(courseId, remoteCourseChangelog);
  const seenGlobal = store.getSeenReleaseVersion('global');
  const seenCourse = store.getSeenReleaseVersion(resolved.courseId);

  const unreadGlobal = Boolean(
    resolved.globalLatest?.version && seenGlobal !== resolved.globalLatest.version
  );

  // Backward-compatibility: legacy users who already closed global 2026.12.29-r4 already saw PDE's 2026.12.29-r4 notes
  let unreadCourse = false;
  if (resolved.courseLatest?.version) {
    if (seenCourse === resolved.courseLatest.version) {
      unreadCourse = false;
    } else if (
      resolved.courseId === 'pde' &&
      resolved.courseLatest.version === '2026.12.29-r4' &&
      seenGlobal === '2026.12.29-r4'
    ) {
      unreadCourse = false;
    } else {
      unreadCourse = true;
    }
  }

  return {
    ...resolved,
    unreadGlobal,
    unreadCourse,
    hasUnread: unreadGlobal || unreadCourse
  };
}

export function markCourseReleasesSeen(store, courseId, remoteCourseChangelog = null) {
  const resolved = resolveCourseChangelog(courseId, remoteCourseChangelog);
  if (resolved.globalLatest?.version) {
    store.setSeenReleaseVersion(resolved.globalLatest.version, 'global');
  }
  if (resolved.courseLatest?.version) {
    store.setSeenReleaseVersion(resolved.courseLatest.version, resolved.courseId);
  }
}

function renderReleaseSectionHTML(release, scopeBadgeText, scopeToneClass) {
  if (!release || !Array.isArray(release.highlights) || !release.highlights.length) return '';
  const itemsHtml = release.highlights
    .map(
      item => `
        <li class="changelog-item">
          <div class="changelog-item-head">
            <span class="changelog-tag">${escapeHtml(item.tag)}</span>
            <strong>${escapeHtml(item.title)}</strong>
          </div>
          <p>${escapeHtml(item.desc)}</p>
        </li>
      `
    )
    .join('');

  return `
    <div class="changelog-scope-block ${scopeToneClass}">
      <div class="changelog-meta-row">
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
          <span class="changelog-scope-pill ${scopeToneClass}">${escapeHtml(scopeBadgeText)}</span>
          <span class="changelog-ver-pill">版本 ${escapeHtml(release.version)}</span>
        </div>
        <span class="changelog-date">更新日期：${escapeHtml(release.date || '')}</span>
      </div>
      ${release.subtitle ? `<p class="changelog-intro">${escapeHtml(release.subtitle)}</p>` : ''}
      <ul class="changelog-list">${itemsHtml}</ul>
    </div>
  `;
}

export function renderScopedChangelogModalHTML({
  courseId,
  courseName,
  remoteCourseChangelog = null,
  status = null,
  onlyUnread = false
}) {
  const resolved = resolveCourseChangelog(courseId, remoteCourseChangelog);
  const showCourse = resolved.courseLatest && (!onlyUnread || status?.unreadCourse);
  const showGlobal = resolved.globalLatest && (!onlyUnread || status?.unreadGlobal);

  const blocks = [];
  if (showCourse) {
    blocks.push(
      renderReleaseSectionHTML(
        resolved.courseLatest,
        `本课程专属 · ${courseName || resolved.courseId}`,
        'scope-course'
      )
    );
  }
  if (showGlobal) {
    blocks.push(
      renderReleaseSectionHTML(resolved.globalLatest, '全站共同更新', 'scope-global')
    );
  }
  if (!blocks.length && resolved.globalLatest) {
    blocks.push(
      renderReleaseSectionHTML(resolved.globalLatest, '全站共同更新', 'scope-global')
    );
  }

  const combinedHistory = [
    ...resolved.courseHistory.map(h => ({ ...h, scopeLabel: `${courseName || resolved.courseId}专属` })),
    ...resolved.globalHistory.map(h => ({ ...h, scopeLabel: '全站共同' }))
  ];

  const historyHtml = combinedHistory.length
    ? `
      <details class="changelog-history">
        <summary>查看本课程与全站历史更新记录（${combinedHistory.length} 条）▾</summary>
        <div class="changelog-history-body">
          ${combinedHistory
            .map(
              rel => `
                <div class="changelog-hist-block">
                  <div class="changelog-hist-ver">[${escapeHtml(rel.scopeLabel)}] ${escapeHtml(rel.version)} · ${escapeHtml(rel.date)}</div>
                  <ul>
                    ${(rel.items || []).map(txt => `<li>${escapeHtml(txt)}</li>`).join('')}
                  </ul>
                </div>
              `
            )
            .join('')}
        </div>
      </details>
    `
    : '';

  return `${blocks.join('')}${historyHtml}`;
}
