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

要核对手机收件，从 [WxPusher 官网](https://wxpusher.zjiecode.com/?utm_source=github&utm_medium=integration&utm_campaign=ci-output&utm_content=guide-home) 获取客户端。按 [首次收件说明](../README.md) 在自己控制的测试仓库配置 Secret，使用[手动示例](manual.yml)验证一次。该步骤会实际发送消息。确认运行编号相符后，再把提醒接入可信流水线。重跑时同一个编号可能对应多次尝试，可按 [GitHub 的运行上下文说明](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#github-context)，在消息中附上 `${{ github.run_attempt }}` 区分。

由 WxPusher 团队独立维护，AI 辅助编写和离线验证。未执行真实工作流或验证设备送达。
