/**
 * Release Changelog & Forced-Read Announcement Data (版本更新公告弹窗)
 *
 * 每次上线新功能时，只需：
 * 1. 将旧的 LATEST_RELEASE 移入 CHANGELOG_HISTORY 顶部；
 * 2. 递增 LATEST_RELEASE.version（如 '2026.12.30-r1'）并更新 highlights。
 * 每个账户在首次进入新版本时会自动弹出一次公告，手动点击关闭后云端记录已读，多设备不再重复弹出。
 */

import { escapeHtml } from './mathRenderer.js?v=20261229m';

export const LATEST_RELEASE = {
  version: '2026.12.29-r4',
  date: '2026-12-29',
  title: '平台功能更新公告',
  subtitle: '全新「用户中心」、8 级「刷题境界等级」、「动态刷题排行榜」与「共享试卷库」已全面上线，你的错题本、掌握进度与个人笔记均完整保留：',
  highlights: [
    {
      tag: '用户中心',
      title: '新增「用户中心」与 8 级「刷题境界」称号（100% 解锁「大道至简」）',
      desc: '点击右上角昵称按钮即可进入用户中心：默认分配「小七仔」专属编号昵称并支持自定义修改，支持在用户中心查看当前课程进度与排名、导出备份或退出登录；按已掌握进度实时解锁「一窍不通 → 初窥门径 → 略知一二 → 小有成就 → 渐入佳境 → 融会贯通 → 胸有成竹 → 大道至简（100%）」8 级称号。'
    },
    {
      tag: '排行榜',
      title: '「知识点 & 榜单」新增双维度动态「刷题排行榜」（进度榜 + 在线时长榜）',
      desc: '各课程独立排行、互不相通，支持按「已完成（已掌握）题数」与「累计在线学习时长」一键切换动态排序，直观查看全校刷题进度、在线时长、境界称号与自己的实时名次，榜单严格隐藏邮箱地址、仅显示同学昵称。'
    },
    {
      tag: '共享试卷库',
      title: '「一键组卷」新增「共享本卷」开关与各课程独立「共享试卷库」',
      desc: '组卷界面新增「是否共享」按钮，下载导出自组试卷时会提醒确认是否共享；选择共享后将自动加入当前课程的独立「共享试卷库」（各课程互不相通），署名共享者昵称并实时记录下载量与点赞量，仅发布者本人与管理员可删除。'
    },
    {
      tag: '个人笔记',
      title: '「笔记与总结」新增「个人笔记」汇总与双排版专属 PDF 直出',
      desc: '每道题下方均可独立记录纯文字与 $...$ 公式笔记，汇总后支持按「题目在上，笔记在下」或「仅导出笔记」两种排版一键直接下载高清 A4 PDF。'
    },
    {
      tag: '护眼 & 导图',
      title: '新增「浅绿护眼模式」、交互式思维导图与全站 PDF 点击直接下载',
      desc: '右上角支持「浅色 → 护眼绿 → 深色」三档配色循环切换；「知识点考频图谱」升级为可点击发散思维导图；所有 PDF 均改为点击直接下载浏览器。'
    }
  ]
};

export const CHANGELOG_HISTORY = [
  {
    version: '2026.12.29-r3',
    date: '2026-12-29',
    items: [
      '上线《数学物理方程》三线表知识点总结与按章切割完整笔记 PDF 阅读导出。',
      '全站 PDF 改为点击直接下载，修正「仅看未标记」筛选并增加无效/退信邮箱实时拦截提醒。'
    ]
  },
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

export function hasUnreadReleaseForAccount(store) {
  return store.getSeenReleaseVersion() !== LATEST_RELEASE.version;
}

export function markLatestReleaseSeenForAccount(store) {
  store.setSeenReleaseVersion(LATEST_RELEASE.version);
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
