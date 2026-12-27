# 中国海洋大学《数学物理方程》历年真题库与智能组卷系统

🌐 **在线访问地址（GitHub Pages）**：https://andyrong921.github.io/ouc-pde-question-bank/

专为中国海洋大学同学打造的动态在线真题练习与智能组卷平台（0 元免服务器架构：**GitHub Pages 前端 + Supabase PostgreSQL / Auth 后端**）。仅限中国海洋大学学生邮箱（`@stu.ouc.edu.cn`）验证注册后访问，支持多设备云端实时同步错题库、笔记与历史模拟试卷。

## 核心功能

1. **海大校内邮箱专属认证（前后端三重校验）**
   - 仅允许 `@stu.ouc.edu.cn` 结尾的学生邮箱注册（前端提示 + Postgres `auth.users` 数据库触发器强拦截 + 全表 Row-Level Security 鉴权）。
   - 支持 **邮箱验证码/链接注册（可设密码，后续密码秒登）** 与 **免密邮箱验证码登录**。
   - 全部 29 套真题与 388 道完整解析均存储于 Supabase 受保护数据库，未登录无法拉取题库内容。
2. **沉浸式真题刷题（题干 → 点击显示答案）**
   - 完整收录 **2007–2023 秋季学期共 29 套真题 · 388 道题**，补全原答案中“见教材/略”及无答案年份（2007AB）的完整推导，并勘误原参考答案中的笔误。
   - 按原卷题型（`简答题` / `解答题` / `计算题` / `证明题` / `综合题`）与 **6 大章节 · 24+ 细粒度知识点图谱**分类练习。
   - 支持「列表刷题」与「专注单题」模式（键盘快捷键 `Space`、`←`/`→`、`W`、`S`、`P`）、合并历年重复考题与随机乱序。
3. **云端同步错题库与个人笔记**
   - 看完答案觉得有难度可一键加入错题库，并可写下个人解题备注；所有进度实时同步到你的 `@stu.ouc.edu.cn` 云端账号，换电脑或平板登录即可无缝续刷。
4. **一键组卷与 2023A 同款排版 PDF / XeLaTeX 导出**
   - 严格复刻 **2023 秋季学期数学物理方程期末考试 A 卷**排版（第 1 页左侧竖向学生信息栏与“装—订—线”、顶部九栏得分表、精确页脚 `+---数学物理方程--- 第 X 页 共 Y 页 +`）。
   - 卷头年份学期默认 **2026 年秋季学期**，初始按生成顺序自动命名为 `……模拟试卷（一）`、`（二）`、`（三）`……支持自定义修改并保存历史组卷记录。
   - 支持按老师划定的重点知识点一键智能组卷，确认无误后导出 **空白试卷 PDF**、**蓝字答案 PDF**（`#0047AB`）、**XeLaTeX 源码（`.tex`）** 及 **Overleaf 一键编译**。

## 管理员配置提示（给全班/全院同学使用前推荐配置）

Supabase 免费计划自带的默认发信服务有 **每小时 2 封邮件** 的速率限制，且默认发送确认链接。准备大规模发给同学使用前，强烈建议在 Supabase Dashboard 完成以下两步（约 2 分钟，依然完全免费）：

1. **配置自定义 SMTP（解除每小时 2 封限制）**：
   - 打开 Supabase Dashboard → `Authentication` → `Notifications (SMTP Settings)` → 开启 **Custom SMTP**。
   - 推荐接入 **QQ 邮箱 / 163 邮箱 SMTP**（开启 SMTP 授权码即可免费发信）或 **Resend** 免费版（每月 3000 封免费）。
2. **自定义中文 6 位验证码邮件模板**：
   - 配置 Custom SMTP 后，前往 `Authentication` → `Emails` → 分别编辑 **Confirm signup** 与 **Magic Link** 模板，加入 `{{ .Token }}`：
     ```html
     <h2>中国海洋大学《数学物理方程》真题库验证码</h2>
     <p>您好！您的 6 位邮箱验证码为：</p>
     <p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#0c2340;">{{ .Token }}</p>
     <p>请在网页中输入上述验证码完成验证，或直接点击：<a href="{{ .ConfirmationURL }}">一键确认登录</a></p>
     ```
3. **配置回调白名单 URL**：
   - 前往 `Authentication` → `URL Configuration`，将 **Site URL** 设为：
     `https://andyrong921.github.io/ouc-pde-question-bank/`
   - 并在 **Redirect URLs** 中添加 `https://andyrong921.github.io/ouc-pde-question-bank/**`。

## 可选：本地 XeLaTeX 后台直出模式

本机安装 TeX Live（`xelatex`）的用户可在本地目录运行：

```bash
python3 latex_server.py
```

页面自动检测到本地服务后，点击导出 PDF 按钮将直接调用本机 `xelatex` 编译出 PDF。
