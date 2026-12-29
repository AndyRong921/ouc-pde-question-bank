/**
 * Scoped Release Changelog & Forced-Read Announcement Engine (分题库独立更新公告 + 全站共同更新)
 *
 * 规则：
 * 1. GLOBAL_RELEASE（共同更新）：所有课程题库都会提醒，每个账号手动关闭一次后全站不再重复弹出。
 * 2. 题库专属更新：
 *    - 公开课程（如 pde）维护在 COURSE_RELEASES[courseId] 中，仅在对应题库内提醒，绝不串台；
 *    - 密码受保护课程的专属更新由服务端按课程返回（remoteCourseChangelog），同样仅在该题库内提醒。
 */

import { escapeHtml } from './mathRenderer.js?v=20261229n';

export const GLOBAL_RELEASE = {
  version: '2026.12.29-r4',
  date: '2026-12-29',
  title: '全站共同更新',
  subtitle: '以下平台级新功能适用于所有课程题库（各题库排行榜与共享试卷库相互独立）：',
  highlights: [
    {
      tag: '用户中心',
      title: '新增「用户中心」与 8 级「刷题境界」称号（100% 解锁「大道至简」）',
      desc: '点击右上角昵称即可进入用户中心：默认分配「小七仔」专属编号昵称并支持自定义修改，支持查看本课进度、在线时长与排名、导出备份或退出登录；按已掌握进度实时解锁 8 级称号（一窍不通 → … → 胸有成竹 → 100% 大道至简）。'
    },
    {
      tag: '双榜排行',
      title: '「知识点 & 榜单」新增各课程独立「刷题排行榜」（进度榜 + 在线时长榜）',
      desc: '各题库独立排行、互不相通，支持按「已完成（已掌握）题数」与「本课在线学习时长」一键切换动态排序，榜单严格隐藏邮箱地址、仅显示同学昵称。'
    },
    {
      tag: '共享试卷库',
      title: '「一键组卷」新增「共享本卷」开关与各课程独立「共享试卷库」',
      desc: '导出下载自组试卷时可选择共享至当前课程的独立共享试卷库，署名共享者昵称并实时统计下载量与点赞量，支持一键载入预览或直下 PDF，仅发布者本人与管理员可删除。'
    },
    {
      tag: '笔记 & 护眼',
      title: '新增「个人笔记」双排版 PDF 直出、「浅绿护眼模式」与交互式思维导图',
      desc: '每题支持纯文字与 $...$ 公式笔记汇总导出专属 PDF；右上角支持「浅色 → 护眼绿 → 深色」三档配色切换；所有 PDF 点击直接下载浏览器，不再跳转打印窗口。'
    }
  ]
};

export const GLOBAL_HISTORY = [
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
      version: '2026.12.29-r4',
      date: '2026-12-29',
      title: '《数学物理方程》题库专属更新',
      subtitle: '仅针对《数学物理方程》题库的内容与讲义更新（不影响其他课程）：',
      highlights: [
        {
          tag: '讲义与总结',
          title: '上线《数学物理方程》三线表知识点总结与按章切割完整笔记 PDF',
          desc: '覆盖波动方程、热传导方程、调和方程与 PDE 分类四大章节，内置四类边界条件三线对照表、核心公式链与一键跳转刷对应历年真题，支持单章与完整版 PDF 直接导出。'
        },
        {
          tag: '真题对齐',
          title: '收录 2007–2024 共 30 套真题（402 道）并对齐课堂笔记解题风格',
          desc: '已增补 2024 秋季 A 卷真题，并全面参照授课笔记统一符号体系、边界条件写法与精简规范推导。'
        }
      ]
    },
    history: []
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
