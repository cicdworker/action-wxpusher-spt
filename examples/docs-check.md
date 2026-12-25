# 文档改了名，旧目录还指向它。什么时候需要提醒自己？

把 `docs/start.md` 挪到 `docs/guide/start.md` 后，文档站构建照常通过。读者点开旧目录里的「快速开始」，才发现入口断了。

可以让 GitHub Actions 每天对照一次默认分支里已经提交的文件。索引从正常变成缺文件时，尝试提醒自己一次。第二天还没修好，Actions 继续标红，手机保持安静。修好后再出问题，才有下一次提醒。

## 先在本机过五天

把 [docs-check.yml](docs-check.yml)、[check-docs.py](check-docs.py) 和 [test-docs-check.py](test-docs-check.py) 放在同一目录。进入这个目录，用 Python 3.9 或更高版本运行下面的命令。

```sh
python3 -I -B -S test-docs-check.py
```

自测用合成的 Git 文件列表和历史记录，直接运行模板里的判断函数。全程离线，不读取你的文档、Git 历史和个人令牌。六组测试通过后可以看到这五天的推演。

| 天 | 索引目标 | 扫描退出码 | would_notify | 理由 |
| --- | --- | --- | --- | --- |
| 1 | 存在 | 0 | False | 有了成功基线 |
| 2 | 缺失 | 3 | True | 上次成功，本次缺文件 |
| 3 | 缺失 | 3 | False | 问题还在 |
| 4 | 恢复 | 0 | False | 重新建立成功基线 |
| 5 | 再次缺失 | 3 | True | 新的一次异常 |

想看一直没有修复的情况，可以在自测文件副本里把第 4 天的 `(TARGET, 0, False)` 改为 `(b"", 3, False)`，再把第 5 天预期改为 `(b"", 3, False)`。此时第 2 天到第 5 天连续缺文件，只会在第 2 天得到 True。

## 把最常点的几条链接圈起来

先在自己的可信仓库中把扫描脚本放到 `examples/check-docs.py`。在 `docs/README.md` 的真实阅读列表前后各放一行注释。保留原有标题和正文，确保这两个标记各只出现一次，且不放在代码块或示例里。

```md
<!-- docs-check:start -->
- [快速开始](./guide/start.md)
- [常见问题](常见问题.md)
<!-- docs-check:end -->
```

上面两条分别对应 `docs/guide/start.md` 和 `docs/常见问题.md`。在仓库根目录可以直接检查**当前提交 HEAD**。

```sh
python3 -I -B -S examples/check-docs.py
```

- **退出 0** 表示列表里的目标都是 Git 记录的普通文件。
- **退出 3** 表示有目标缺失，扫描结果会给出索引行号。先查文件是否提交、大小写和相对路径。符号链接及子模块也不算普通文件。
- **退出 2** 表示无法完成检查。先查 Git、编码、标记和列表语法。这类错误不会触发手机提醒。

脚本只读本地 Git 对象。刚改好却仍报错时，先确认修复是否已经提交。这个检查无法验证生成后的网址、页面标题、锚点或站点是否已经部署成功。

**支持的范围**为 UTF-8 索引，最大 256 KiB。标记之间可留空行，其余每行只放一条上述格式的链接，共 1 到 500 条。路径从 `docs/` 起算，可带 `./`，目录和文件名以文字、数字或下划线、连字符开头，其余还可含点，扩展名为小写 `.md`。带空格、上级路径、外链、查询参数、片段及其他 Markdown 语法的条目请放在标记外。脚本按行匹配，不解析整篇 Markdown。

## 在可信的默认分支先试扫描

1. 审阅脚本和模板，以及模板中两个固定到完整提交号的 Action。只在自己信任、限制写权限的仓库启用。保护默认分支，要求人工审查工作流、脚本和依赖变更。保留 `examples/` 下的模板副本供自测。
2. 手动将模板另存为 `.github/workflows/docs-check.yml`。文件名参与历史查询。先保留通知开关未设置，提交到默认分支。
3. 在 **Actions → Daily docs check → Run workflow** 选默认分支。查看 **Scan docs index → Inspect tracked targets**。手动检查即使发现问题也只在 Actions 标红。其他分支和重新运行会跳过，修复后请发起一次新的手动检查。
4. 等一次正常的定时检查成功。这才是提醒所需的基线，手动结果不计入。模板按 UTC 22:17 排队，对应北京时间次日 06:17。[GitHub 定时运行说明](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) 提醒高峰期任务可能延迟或丢失，公开仓库连续 60 天没有活动也可能停用定时任务。

## 想收到提醒，再单独开启

从 [WxPusher 官网](https://wxpusher.zjiecode.com/?utm_source=github&utm_medium=integration&utm_campaign=docs-check&utm_content=guide-home) 获取客户端，按 [个人推送指南](https://wxpusher.zjiecode.com/docs/spt.html?utm_source=github&utm_medium=integration&utm_campaign=docs-check&utm_content=guide-spt#get) 获取自己的 SPT。拿到令牌的人可以向你推送消息。

1. 在仓库 **Settings → Environments** 建立 `docs-alerts`，部署分支规则只放行可信默认分支的确切名称，不放行标签。无法设置此限制时保留扫描模式。
2. 只在这个环境的 **Environment secrets** 新增 `WXPUSHER_DOCS_SPT`。确保仓库和组织范围没有同名 Secret。不要写入代码、普通变量、日志或问题单。
3. 最后到 **Settings → Secrets and variables → Actions → Variables** 新增仓库变量 `WXPUSHER_DOCS_ALERTS`，值填 `on`。改为 `off` 可关闭后续提醒，定时扫描仍会执行。不要把这个模板改作 PR 触发器。

扫描任务只有仓库内容读取权限。出现明确缺失后，另一个任务用 GitHub 自带的临时令牌只读核对[定时运行记录](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow)和[上次扫描步骤](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt)。通知任务单独运行，不拉取仓库，只将固定提示和本次运行编号作为消息正文。收到后在 Actions 找到对应编号，按扫描行号修复。发送步骤成功表示服务端已受理，设备是否收到需另行确认。

## 什么时候会保持安静？

- 刚接入就已经有坏链接、上次定时失败、被取消、跳过、重跑或缺少成功的扫描步骤，均不发。配置错误、读取历史失败也不发。应定期检查 Actions 中的红色记录。
- 手动和定时任务分开排队。定时任务只接受当前运行是同一工作流、同一默认分支最新一条定时记录，且与前一次创建时间相隔大于 12 小时、小于 36 小时。遇到排队冲突、历史延迟或漏跑，可能错过提醒。改频率时要一起调整这个时间范围。
- 判断单位是整份索引。旧问题还在时新增第二处缺失，不会单独响。修复后必须有一次成功的定时扫描才会重新开始提醒。
- 这是一种尽量减少重复的策略。历史被删除、并发状态变化、发送中断或网络超时都可能影响判断或收件。没有独立的送达记录，也不会自动补发。

本文由 WxPusher 团队编写，AI 辅助整理示例与测试。演练使用合成数据，未执行真实云端定时任务或发送通知。
