/**
 * Release Changelog & Forced-Read Announcement Data (版本更新公告弹窗)
 *
 * 每次上线新功能时，只需：
 * 1. 将旧的 LATEST_RELEASE 移入 CHANGELOG_HISTORY 顶部；
 * 2. 递增 LATEST_RELEASE.version（如 '2026.12.30-r1'）并更新 highlights。
 * 所有同学下次打开页面时会自动弹出新版公告，需手动点击关闭按钮后才会记录已读。
 */

import { escapeHtml } from './mathRenderer.js?v=20261229j';

export const CHANGELOG_STORAGE_KEY = 'ouc_pde_seen_release_version';

export const LATEST_RELEASE = {
  version: '2026.12.29-r3',
  date: '2026-12-29',
  title: '平台功能更新公告',
  subtitle: '以下新功能已无影响上线，你的错题本、掌握进度与个人笔记均完整保留：',
  highlights: [
    {
      tag: '个人笔记',
      title: '「笔记与总结」新增「个人笔记」汇总与双排版专属 PDF 直出',
      desc: '每道题下方新增独立「个人笔记」按钮（支持文字与 $...$ 公式实时预览，自动云端同步）；所有题目笔记自动汇总至「笔记与总结 → 个人笔记」，可筛选勾选并按「题目在上，笔记在下」或「仅导出笔记」两种排版一键直接下载高清 A4 PDF。'
    },
    {
      tag: '思维导图',
      title: '「知识点考频图谱」升级为交互式树状发散思维导图',
      desc: '在「知识点 & 榜单」中默认展示中心辐射思维导图：点击章节分支展开具体知识点叶子，再点击叶子即可直接查看对应历年真题或直达知识点总结，并支持「全景展开」与「卡片列表」自由切换。'
    },
    {
      tag: '笔记与总结',
      title: '上线《数学物理方程》三线对照表知识点总结与按章完整笔记 PDF',
      desc: '新增「知识点总结」（四类边界三线对照表与精简公式链）以及「完整笔记」（按一至四章切分的高清 LaTeX 笔记，支持在线预览、单章导出与整本下载），并精简了分离变量法题目解答过程。'
    },
    {
      tag: 'PDF 直下',
      title: '全站 PDF 点击即直接下载，不再跳转打印窗口另存',
      desc: '组卷中心的「导出空白试卷 PDF」「导出带答案 PDF（蓝字）」及专属笔记 PDF 均改为浏览器直接生成并下载高清 A4 文件（深色与护眼绿模式下导出仍自动保持白纸黑字蓝答案）。'
    },
    {
      tag: '护眼配色',
      title: '新增「浅绿护眼模式」，支持三档屏幕配色一键切换',
      desc: '右上角配色按钮现支持「浅色 → 护眼绿 → 深色」三档循环切换并自动记住偏好，长时间刷题更舒适。'
    },
    {
      tag: '体验优化',
      title: '修正「仅看未标记」筛选逻辑 & 无效邮箱实时退信拦截',
      desc: '原「仅看未掌握」更名为「仅看未标记」，严格仅显示既未标掌握也未入错题库的题目；注册与验证邮件若因邮箱拼写有误或退信未能发出，将直接报错提醒填写正确有效的海大别名邮箱（与纯学号邮箱提示区分开）。'
    }
  ]
};

export const CHANGELOG_HISTORY = [
  {
    version: '2026.12.28',
    date: '2026-12-28',
    items: [
      '新增随屏幕上下滑动可拖动的悬浮「试题篮」，随时查看与移出已选题目。',
      '新增纯学号邮箱注册拦截提醒（按海大网信中心规定提示使用别名邮箱）。',
      '新增左上角多课程切换底座，并收录《数学物理方程》2024 秋季 A 卷与课堂笔记风格解析对齐。'
    ]
  },
  {
    version: '2026.12.27',
    date: '2026-12-27',
    items: [
      '上线深色护眼模式、全校匿名高频错题榜 Top 20 与题库本地版本号缓存秒开。',
      '支持手机端自适应底部导航与滑动筛选抽屉，支持勾选「保持登录状态」。'
    ]
  }
];

export function hasUnreadRelease() {
  try {
    return localStorage.getItem(CHANGELOG_STORAGE_KEY) !== LATEST_RELEASE.version;
  } catch {
    return true;
  }
}

export function markLatestReleaseSeen() {
  try {
    localStorage.setItem(CHANGELOG_STORAGE_KEY, LATEST_RELEASE.version);
  } catch {
    // ignore private browsing storage errors
  }
}

export function renderChangelogModalHTML() {
  const itemsHtml = LATEST_RELEASE.highlights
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

  const historyHtml = CHANGELOG_HISTORY.length
    ? `
      <details class="changelog-history">
        <summary>查看历史更新记录（${CHANGELOG_HISTORY.length} 个早期版本）▾</summary>
        <div class="changelog-history-body">
          ${CHANGELOG_HISTORY.map(
            rel => `
              <div class="changelog-hist-block">
                <div class="changelog-hist-ver">${escapeHtml(rel.version)} · ${escapeHtml(rel.date)}</div>
                <ul>
                  ${rel.items.map(txt => `<li>${escapeHtml(txt)}</li>`).join('')}
                </ul>
              </div>
            `
          ).join('')}
        </div>
      </details>
    `
    : '';

  return `
    <div class="changelog-meta-row">
      <span class="changelog-ver-pill">版本 ${escapeHtml(LATEST_RELEASE.version)}</span>
      <span class="changelog-date">更新日期：${escapeHtml(LATEST_RELEASE.date)}</span>
    </div>
    <p class="changelog-intro">${escapeHtml(LATEST_RELEASE.subtitle)}</p>
    <ul class="changelog-list">${itemsHtml}</ul>
    ${historyHtml}
  `;
}
