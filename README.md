# WxPusher Simple Push for GitHub Actions

在 GitHub Actions 里给自己发一条纯文本通知。适合夜间测试、备份校验等无人值守的任务。一个步骤对应一个收件人。可以把通知单独放在失败分支，正常时保持安静。

Send one personal notification from a trusted workflow using a [WxPusher Simple Push Token](https://wxpusher.zjiecode.com/docs/spt.html). This JavaScript action uses the runner’s Node.js 24 runtime and has no package dependencies.

[为什么提醒步骤报错，手机却可能已经收到消息？](examples/replay.md) 用六组离线示例对比请求前、请求中和受理后的失败。无需配置令牌。

[文档改名后，如何只在索引刚失效时提醒自己？](examples/docs-check.md) 用五天合成记录离线演练，手动检查和恢复时保持安静。

## 第一次收件 / First notification

1. 从 [WxPusher 官网](https://wxpusher.zjiecode.com/?utm_source=github&utm_medium=integration&utm_campaign=action-spt-202612&utm_content=home) 获取客户端。在「我的 → SPT」查看个人令牌。[首次收件演示](https://wxpusher.zjiecode.com/tutorials/simple.html)
2. 在自己控制的测试仓库打开 **Settings → Secrets and variables → Actions → New repository secret**，名称设为 `WXPUSHER_SPT`。值仅保存在 Secret 中。获得令牌的人可以给你发送消息。
3. 审阅此 Action 的代码，在可信的默认分支创建 `.github/workflows/notice.yml`，粘贴下列配置。在 Actions 页选择 **WxPusher check → Run workflow**，确认选择的是可信默认分支，再执行一次。
4. 打开客户端，核对消息中的运行编号。通过后，移除这个演练文件，按下节复用到日常任务中。

Store your personal token as a GitHub Actions secret named `WXPUSHER_SPT`. Review the code and use a trusted test repository. Add the workflow to its default branch and run it manually from that branch. Confirm the run number on your device. For production, [pin the reviewed version to its full commit SHA](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions).

```yaml
name: WxPusher check
on:
  workflow_dispatch:
permissions: {}
jobs:
  notify:
    runs-on: ubuntu-latest
    timeout-minutes: 2
    steps:
      - uses: cicdworker/action-wxpusher-spt@410974548320c813b303fc4f09823d2f43a4dd40 # v1.0.0
        with:
          spt: ${{ secrets.WXPUSHER_SPT }}
          message: "Manual check #${{ github.run_number }}"
```

## 只在失败时通知 / Notify on failure

把下方任务放到已有工作流的 `jobs` 下，与测试任务同级。将两处 `check` 换成你的任务 ID，确认可信分支名称。示例只对 `main` 上的 push 生效。若上游成功、被跳过或整次运行被取消，通知任务会跳过。测试本身的失败状态会保留。

Add this job under `jobs` in a workflow that runs on trusted pushes to a protected `main` branch. Replace both references to `check` with the upstream job ID. A failed matrix job can feed this single notification job. Each new run or retry can generate another alert.

```yaml
  notify:
    needs: check
    if: failure() && !cancelled() && needs.check.result == 'failure' && github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions: {}
    timeout-minutes: 2
    steps:
      - uses: cicdworker/action-wxpusher-spt@410974548320c813b303fc4f09823d2f43a4dd40 # v1.0.0
        with:
          spt: ${{ secrets.WXPUSHER_SPT }}
          summary: "CI failed"
          message: "Check CI run #${{ github.run_number }}"
```

## Inputs and delivery

| Input | Purpose |
| --- | --- |
| `spt` | Required. A single personal Simple Push Token supplied through a secret. |
| `message` | Required. Nonblank plain text, up to 40,000 UTF-16 code units and 65,535 UTF-8 bytes. Keep it short. The service can impose additional limits. |
| `summary` | Optional. Up to 100 UTF-16 code units. |

`accepted=true` 表示接口和唯一的收件目标都返回了受理码。是否到达设备请查看客户端。超时后先查收件记录，避免重复通知。不要在消息中加入完整日志、密钥、提交说明或个人信息。

The action sends the token, plain text and optional summary to the fixed WxPusher HTTPS endpoint. It uses a ten-second timeout, rejects redirects and never retries automatically. Only an HTTP success with code `1000` for both the request and the single recipient produces the output `accepted=true`. Check the inbox before retrying a timeout. A failure to write the output after acceptance also fails the step.

Keep the token out of source, screenshots and logs. Use only trusted workflows and static message templates. Never expose secrets to untrusted pull requests or execute untrusted code in the notification job. Rotate any exposed token in the client and update the secret. These examples need no checkout or repository permissions.

## Offline checks

Run `node --test index.test.js` with Node.js 24. Tests inject a simulated transport and output writer. No credentials, workflow runner or live push are required.

由 WxPusher 团队维护，使用 AI 辅助开发和测试。Maintained by the WxPusher team with AI assistance. This is an independent integration for GitHub Actions.
