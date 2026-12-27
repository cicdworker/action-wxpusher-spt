# GitHub Actions 提醒步骤报错，为什么手机仍可能收到消息？

假设运行编号是 42。你准备重试失败的通知步骤时，手机已经收到一条「Check CI run #42」。先别重跑。看这条错误出现在哪一步。

```text
WxPusher accepted the request, but the output could not be written.
```

这个 Action 会先检查接口和单个收件目标的受理结果，然后向 GitHub Actions 的输出文件追加 `accepted=true`。第二步写入失败，第一步也已经完成了。再跑一次，就可能重复提醒。

## 六次演练，不用真实令牌

在仓库根目录用 Node.js 22 或 24 运行下面这条命令。也可只保留 [index.js](../index.js) 和 [examples/replay.cjs](replay.cjs)，保持这两个文件的相对位置。

```sh
node examples/replay.cjs
```

脚本直接调用本仓库的 `run`，传入模拟响应，输出只记在内存。它不读取实际工作流的环境变量，不联网，也不发送消息。表中 Output 统计的是尝试写入的次数。

| 场景 | 模拟 POST | Output | Action | 下一步 |
| --- | ---: | ---: | --- | --- |
| missing-secret | 0 | 0 | error | 核对 Secret 名称与可用范围，别把值打印出来 |
| missing-output | 0 | 0 | error | 输出文件的路径变量缺失，请求前就停下了 |
| rejected | 1 | 0 | error | 接口外层成功，收件目标未确认受理 |
| timeout | 1 | 0 | error | 结果未知。先在手机上查这次运行编号 |
| output-error | 1 | 1 | error | 已受理，写输出失败。先查收件记录，再排查运行环境 |
| accepted | 1 | 1 | ok | 接口受理并写出成功，设备收件仍需核实 |

请比较第二行和第五行。两次都和输出文件有关，只有第五行已经请求了接口。演练命令把预期中的报错也视为正确结果，六行都符合预期时，命令本身正常结束。

## 如果 notify 显示 Skipped

先看 [失败通知示例](on-failure.yml)。样例中的 `test 1 = 1` 固定成功，默认不会提醒。通知任务要求可信 main 分支上的 push、依赖任务失败，且运行没有取消。把这段判断原样复制到手动触发的演练里，事件条件也不会匹配。上面的六行只演示 Action **开始执行后**的行为，未模拟 GitHub 调度。

## 两项检查失败，打包被跳过，手机该收到几条？

夜间的单元测试和静态检查都失败了，打包任务因此没有运行。若通知只检查 `needs.package.result`，看到的就只有 `skipped`。让同一个 `notify` 直接依赖三个任务，就能把这一轮的结果合成一条消息。

```text
#42 attempt 1 unit=failure lint=failure package=skipped
```

先查 `unit` 和 `lint`。打包还没开始，暂时没有打包结果。想比较只失败一项、同时失败两项和重跑时的变化，可在仓库根目录运行[离线练习](nightly-summary.cjs)。

```sh
node examples/nightly-summary.cjs
```

想让两个失败只产生一次提醒，先把通知从各项检查里移到独立任务。这里的 POST 是模拟请求次数。脚本用本仓库的 Action 和合成状态验证消息，未模拟 GitHub 调度。对照 `both`、`manual`、`rerun` 三行，三次都有预览，只有第一行会模拟一次发送。

[可复制的工作流](nightly-summary.yml)只有手动触发，始终只预览。在可信测试仓库将示例放到默认分支的工作流目录，手动运行时选择 `both`，看 `notify` 的预览步骤。两项检查会故意失败，打包和实发步骤会跳过。选择 `pass` 时整个通知任务都会跳过。

接入已有的夜间工作流时，可按以下顺序操作。

1. 确认仓库的可信默认分支为 `main`，仓库和组织没有预设 `WXPUSHER_NIGHTLY_SUMMARY`。只复制 `notify` 到现有工作流的 `jobs` 下。把 `needs`、失败条件和消息模板中的三个任务 ID 一起换掉。保留固定的显示名，不拼接日志或提交说明。
2. 先看失败时的预览，再按下方说明配置 Secret。确认愿意发送运行编号、尝试次数和三项状态后，把 Actions 变量 `WXPUSHER_NIGHTLY_SUMMARY` 设为 `send`。**开启后会真实发送**，删除变量可停发。
3. 这个任务只在每次定时运行的第一次尝试时提醒，要求至少一项直接依赖失败且整次运行未取消。同一轮重跑失败只预览。若通知本身失败，先按上表核对受理与收件记录。

## 首次收件与复用

要核对手机收件，从 [WxPusher 官网](https://wxpusher.zjiecode.com/?utm_source=github&utm_medium=integration&utm_campaign=ci-output&utm_content=guide-home) 获取客户端。按 [首次收件说明](../README.md) 在自己控制的测试仓库配置 Secret，使用[手动示例](manual.yml)验证一次。该步骤会实际发送消息。确认运行编号相符后，再把提醒接入可信流水线。重跑时同一个编号可能对应多次尝试，可按 [GitHub 的运行上下文说明](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context)，在消息中附上 `${{ github.run_attempt }}` 区分。

由 WxPusher 团队独立维护，AI 辅助编写和离线验证。未执行真实工作流或验证设备送达。
