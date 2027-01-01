# Gitea Actions 只在主分支检查失败时提醒

你在 Gitea 看到了失败的流水线，手机却没有动静。先分开验证两件事。第一，Runner 能不能加载 Action、传入消息并写回输出？第二，检查失败时，通知任务有没有运行？

下面用独立的 WxPusher Action。只需一个受信任的测试仓库，无需给通知任务检出仓库代码。开始前确认管理员允许从 GitHub 加载 Action，运行标签能匹配支持 Node.js 24 的 Runner。示例用 `ubuntu-latest`，按你的实例调整。若实例禁止外部 Action，请遵守现有策略。

## 1. 不配令牌，先手动运行

把 [gitea-preview.yml](gitea-preview.yml) 放在默认分支的 `.gitea/workflows/` 下。进入 Actions，手动运行 **WxPusher preview**。看最后一步是否出现 `Preview passed. No notification requested.`。这表示消息格式和步骤输出都通过了检查。此时手机不会收到消息。

- Gitea 支持[用完整地址引用另一个 Git 主机的 Action](https://docs.gitea.com/usage/actions/comparison/)。这里固定了审核用的代码提交。只写仓库名时，实例可能去其他主机查找。
- 预览步骤应包含 `mode: preview`，完全省略 `spt`。旧版 v1.0.0 不支持预览，保留令牌可能导致实际发送。
- 预览也会经过 Runner 日志。用固定短句，别填命令输出、仓库地址、密钥、错误堆栈或真实任务内容。

## 2. 让已有检查决定是否提醒

下面这一段放在已有工作流的 `jobs` 下，与检查任务同级。示例假设工作流只接受受保护的 `main` 分支的 `push`，检查任务 ID 是 `check`。需要更名时，同步替换 `needs` 和 `needs.check.result`。使用受信任的独立执行环境，确保修改工作流或运行器的人也有权使用对应的 Secret。

```yaml
  notify:
    needs: check
    if: failure() && !cancelled() && needs.check.result == 'failure' && github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions: {}
    steps:
      - uses: https://github.com/cicdworker/action-wxpusher-spt@a38ef6ecfd95a27c88479764ca4ecc81e1165d2d
        with:
          mode: preview
          message: "主分支检查失败，请查看 Gitea。"
```

先保持预览模式，在独立测试仓库用可控的通过、失败两种结果核对。预览步骤成功不会把失败的检查改成成功。也可以等下次正常运行再观察，别故意破坏正在使用的分支。

| 观察到的情况 | 应看到的通知任务 |
| --- | --- |
| 主分支检查通过 | 跳过 |
| 主分支检查失败 | 执行一次预览，原检查仍失败 |
| 其他分支 | 不触发这条提醒 |

## 3. 只给自己的账号启用一次真实验证

在 WxPusher 客户端「我的 → SPT」复制个人推送令牌。按 [Gitea Secrets 说明](https://docs.gitea.com/usage/actions/secrets/)在可信的测试仓库内保存为 `WXPUSHER_SPT`，确认可以私密使用。然后将上一步通知任务里的 `with` 块完整替换为下面三项。

```yaml
        with:
          mode: send
          spt: ${{ secrets.WXPUSHER_SPT }}
          message: "主分支检查失败，请查看 Gitea。"
```

下次符合条件时会**真实发送**。核对同一账号收件箱里的短句和时间。只在收件箱中确认到达后，再把这个任务用于日常检查。想暂停时，移除通知任务或恢复完整的无令牌预览块。

`accepted=true` 表示服务和唯一收件目标均确认受理。超时或输出写入失败也可能已经发出，先查收件再考虑重跑。每次重新执行都有可能再发一条。Runner 整体离线时，通知任务也可能无法启动。

## 验证范围

使用 [Gitea Runner 6.2.1](https://gitea.com/gitea/runner/releases/tag/v6.2.1) 的本地执行模式和 Node.js 24，使用本地副本替代远程下载，检查了手动预览、主分支成功和失败、其他分支、无效模式与缺失令牌。发送逻辑只用模拟传输验证。未连接真实 Gitea 实例、从远程 Runner 下载该 Action、实发或核实手机收件。这是针对自有软件 WxPusher 的独立适配，使用 AI 辅助编写和测试。
