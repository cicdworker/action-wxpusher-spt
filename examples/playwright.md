# Playwright 合并报告返回 0，为什么还要提醒？

把两组用例分开跑。第一片通过，第二片失败。假如第二片的报告迟到了，合并手头的第一份报告，会得到一个看似正确的「通过」。等两份报告都到齐再合并，命令仍然返回 0。

用 Playwright Test 1.66.1 做了一个本地实验。两片各有一条用例，下面是特意构造的两个独立现场。

| 交给合并命令的报告 | 合并退出码 | Reporter 的 onEnd | 本地预览 |
| --- | --- | --- | --- |
| 只有通过的第一片 | 0 | passed | 分片报告不完整 |
| 两片齐全，第二片失败 | 0 | failed | 测试未通过 |

所以我会按这个顺序处理。先核实报告齐了，再看**分片原始结果和合并报告的最终状态**。只在汇总任务里放一个提醒步骤。真实流水线缺片时就停止合并，单独报告缺片。表中的第一行是反例。

## 在本机重现

使用本仓库含这份文档的主分支源码。在仓库根目录运行，需要 macOS 或 Linux、Node.js 22 或 24、npm。第二行从 npm 安装指定版本到独立目录。演练本身不启动浏览器、不访问站点、不读取令牌。不要把真实报告或外部 PR 的报告放进练习目录。

```sh
lab="$(mktemp -d)" &&
  npm install --prefix "$lab" --ignore-scripts --no-audit --no-fund --omit=optional @playwright/test@1.66.1 &&
  node examples/playwright-lab.cjs "$lab"
```

[演练代码](playwright-lab.cjs)自动生成两条临时用例，第二条故意失败。合并会在输入目录解出文件，因此两轮分别用干净的副本。脚本对接本仓库 Action 的预览模式，将输出写入内存，并拦截网络调用。它会清理自己创建的用例和报告。安装依赖的临时目录留给你复用。

```text
1/2 reports | merge exit 0 | onEnd passed
  PREVIEW Playwright 分片报告不完整，请检查流水线。
2/2 reports | merge exit 0 | onEnd failed
  PREVIEW Playwright 测试未通过。
2/2 successful control | no reminder
```

前两段来自实际测试进程和合并命令。最后一行是合成对照，两个成功状态加上完整、通过的报告，应该安静。两次预览是两场独立实验，同一次流水线只取最终一次判断。

## 用在 GitHub Actions

假设你已有两个作业。改动前先确认它们具备以下行为。

- `shards` 运行测试，保留原始失败结果。不要用 `continue-on-error` 隐藏失败。矩阵设置 `fail-fast: false`，让其他片也能完成。每片在非取消情况下保留自己的 blob 报告。
- `verify` 等待分片结束，即使有片失败也要核对报告。按预期任务清单核对来源、运行编号、尝试批次、分片身份和完整性。缺失、重复、空包、解析出错或状态异常均让作业失败。用[独立合并配置](https://playwright.dev/docs/test-sharding#merge-reports-cli)检查 [Reporter.onEnd](https://playwright.dev/docs/api/class-reporter#reporter-on-end) 的结果。练习中的文件名检查只适用于脚本刚生成的两份报告。

把下面这段放在可信工作流的 `jobs` 下，按实际作业名修改。它只看[依赖任务的结果](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#needs-context)，不会下载报告或读取用例内容。预览用固定提交，不需要 Secret。整个工作流被取消时跳过。两项都成功时也跳过。

```yaml
preview:
  needs: [shards, verify]
  if: >-
    !cancelled() &&
    (needs.shards.result != 'success' || needs.verify.result != 'success')
  runs-on: ubuntu-latest
  permissions: {}
  timeout-minutes: 2
  steps:
    - id: notice
      uses: cicdworker/action-wxpusher-spt@a38ef6ecfd95a27c88479764ca4ecc81e1165d2d
      with:
        mode: preview
        message: Playwright 检查未完成或未通过，请查看流水线。
    - name: Confirm preview
      env:
        PREVIEWED: ${{ steps.notice.outputs.previewed }}
      run: test "$PREVIEWED" = true
```

先用合成场景核对未通过时只有一个预览作业、全部通过时静默。准备实际接收时，按[主说明中的首次收件步骤](../README.md)独立确认收件。只在自己控制的可信定时任务里启用发送，保留单独的汇总作业。切换模式时同步去掉只用于预览的断言。不要让能运行外部代码的分片或报告合并作业接触收件令牌。重新运行整次流水线也可能再次提醒。

AI 辅助编写和测试。macOS arm64 下已用 Node.js 22 和 24 执行本地实验。工作流片段只检查语法，未在线运行或实发。
