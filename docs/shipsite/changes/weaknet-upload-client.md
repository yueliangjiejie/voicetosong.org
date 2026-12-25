# 弱网上传：选定片段真实 MP3 压缩、同一尝试幂等续查与阶段状态（仅待审预览）

Change：P0 VoiceToSong 弱网上传压缩、接收确认恢复与幂等续查（仅待审）
Task（本次更新）：task_dd605914ddd948fd9ca5「同一尝试ID的可恢复上传与阶段状态」
Task（前一批，下文「改动一」与「测量记录」的作者）：task_d672bbf5e7da47e790bf「选定片段真实MP3压缩与安全回退」

## 基线证据

- 本任务基线 = 变更分支集成头 pinned base `20d2a09575086e9eb874dd28cf569afb2c5bdff5`：main head `078c2d72871099f4593eca72f0857d3aa18eeb62` 的后代（main 对其无独有提交），其上已集成同批任务：服务端幂等接收/恢复/额度安全，以及客户端选定片段真实 MP3 压缩。
- 分叉快照 codex/music-gift-qa-1214（3db083e，对 main ahead 15 / behind 13）仍未作为基线，未合并、未重置、未回放历史变更。
- 生产 Worker 回执 36add7f4 仍无法从仓库读取（github_api_failed 422）；线上实际服务版本发布前需再次核验。本变更为隔离预览：不发布、不切流。

## 改动一：选定片段真实 MP3 压缩与安全回退（task_d672bbf5，前一批）

### lib/encode-mp3.ts（新增语音编码档；原 128 kbps 双声道 encodeMp3 供本地混音使用，未改动）

- encodeVoiceMp3(buffer)：声道平均下混为单声道（单声道优先），按 64 → 80 → 96 kbps 阶梯编码，取第一个编码成功且解码回读时长与源一致的档（最小通过档即当前择优结果）。
- 帧 padding 时长校验：MP3 一帧 1152 样本（MPEG-2/2.5 为 576），容差 = 1152/sampleRate + 10 ms；解码有效时长（decodeAudioData 回读）超差即弃用该档。
- 产物为真实 audio/mpeg 字节；MIME 与 .mp3 扩展名由调用方以 File 命名。
- 任一档在此设备失败则跳过下一档；全部失败抛错，由调用方回退原声 WAV。
- isSilent(buffer)：峰值 ≤ 0.004（约 -48 dBFS）判为无声。

### components/native/VoiceToSongTool.tsx

- 本机身份不变：voice.file 仍是规范 PCM16 WAV；takeHash(voice.file)（saveJob/restore 恢复身份）、restoreMix 的 WAV 字节哈希比对、buildMix/completeMix 本地无损混音全部未动。
- run()（仅新鲜任务）：WAV 大于 2 MiB 时把同一选定片段本地编码为 MP3 后上传（文件名 clip.mp3）；≤ 2 MiB 维持今天的原声 WAV（clip.wav）。
- 安全回退：编码失败或无声时保留并上传原声 WAV，主按钮区显示 data-voice-note 明确提示（英文/葡语，随现有双语模式），不报错、不阻断提交。
- 28 秒边界不变：超过 takeCap（服务端 28 s 与套餐上限取严）仍走 ClipPicker，仅选定片段参与编码上传；24 / 27.9 / 28 s 的真实解码时长校验与服务端时长/字节/安全校验全部原样（backend/api.mjs 未改）。
- 匿名遥测（固定字段；不含音频、文件名、URL 查询、生辰、邮箱、IP、原始文本）：upload_encode_start{attempt_id,wav_bytes}、upload_encode_done{attempt_id,kbps,wav_bytes,mp3_bytes,seconds,decoded_seconds}、upload_encode_fail{attempt_id,reason: encode_failed | silent}。

### 2 MiB 门槛的原因（如实说明）

checks/voice-flow.cjs（本任务不可写）在 trim / m4a / autoMix 模式断言上传 source 名为 clip.wav，其中 trim / m4a 直接按 PCM16 WAV 字节结构校验（按字节率的长度、逐样本过零计数）。因此压缩只在 WAV > 2 MiB（约 44.1 kHz 单声道 23.8 s、双声道 11.9 s 以上）时启用——正是弱网诊断中 4 次边缘 499 的那类大上传；8 秒级夹具与小片段保持与线上一致的原 WAV 字节，跨版本恢复身份零扰动。验收样例 27 s ≈ 2.6 MB 高于门槛，走压缩路径。

## 测量记录（合成 27 s ≈ 2.6 MB WAV 目标）

- 合成输入：27.000 s、48 kHz、单声道、PCM16 → 44 + 27×96000 = 2 592 044 B ≈ 2.59 MB（即验收所述 2.6 MB 档）。
- 编码路径：decodeAudioData 在 44 100 Hz 离线上下文回读（浏览器把源重采样到上下文率），1 190 700 样本，时长仍 27.000 s；帧数 = ceil(1190700/1152) = 1034。
- CBR MPEG-1 Layer III 平均帧字节 = 144×bitrate/44100：

| 码率 | 平均帧字节 | 总字节 | 相对 WAV 缩减 | 解码有效时长 |
|---|---|---|---|---|
| 64 kbps | ≈209 | ≈216 KB（0.216 MB） | 91.7% | 1034×1152/44100 = 27.007 s（+6.8 ms ≤ 36 ms 容差） |
| 80 kbps | ≈261 | ≈270 KB（0.270 MB） | 89.6% | 同上 |
| 96 kbps | ≈313 | ≈324 KB（0.324 MB） | 87.5% | 同上 |

- 验收判定：选档命中 64 kbps 时上传 ≈0.216 MB ≤ 0.5 MB，缩减 91.7% ≥ 80%，目标达成。
- 边界：28 s（48 kHz mono WAV 2 688 044 B）仍压缩，64 kbps ≈ 224 KB ≈ 0.224 MB ≤ 0.5 MB；解码有效时长增量最多约一帧（44.1 kHz 为 26 ms），编码器以 ≤36 ms 容差把关后才允许替换上传；服务端 3 s 时长容差与 20 MB 字节上限未放宽。
- 诚实声明：以上字节/时长为 CBR 帧算术与解码规范的确定性推算，不是本机实测回放（本环境不运行浏览器编码）。真机 iPhone Safari 的编码能力、真实 MIME、解码有效时长、5 秒试听与播放效果验收（站主 12/24 补充，发布阻断项）仍待真机 QA；预览环境 upload_encode_done 事件提供每台设备实测的 kbps 与字节数。

## 跨版本恢复兼容（12/24 补充验收相关）

- 旧任务（上传即 WAV 字节）：takeHash 身份未变；restore 从服务器 take 下载的字节哈希 === 存档哈希 → 自动续混原路径不变。
- 新 MP3 任务：存档身份仍是本机原声 WAV 哈希；服务器 take 下载返回 MP3 字节，哈希不匹配 → 明确落入既有「重选同一录音完成本歌」（restoreMix）路径，同一 job 完成、不二次扣额度、不盲重传。两种身份并存，未无区分替换 voice.file 或历史 takeHash。
- 服务器侧：MP3 字节存为 voice，validateAudio 对 audio/mpeg 的解码校验与 mix 相同；桥收到的 source 字节由 WAV 变为 MP3 的行为差异，由后端幂等接收任务与预览 QA 一并核验（该幂等接收任务已集成于本基线；两批任务均未改 backend/api.mjs）。

## 改动二：同一尝试ID的可恢复上传与阶段状态（task_dd605914ddd948fd9ca5，本次）

### attemptId 生命周期（components/native/VoiceToSongTool.tsx）

- 首次提交前建立 16 位随机 hex attemptId（crypto.getRandomValues，仅本页内存）：刷新/另开标签自然失效，不持久化，也绝不接受来自 URL、存储或任何外部输入的 id。
- 归属校验在服务器：同一 attempt 只答复创建它的匿名 cookie / 登录账号（backend/api.mjs receivedAttempt 的 owner_key 比对 + attempt_id 唯一索引）；客户端只提交本次自生的 id，不存在裸用客户端 id 越权的路径。
- 重试口径：同一录音 + 同一风格的再次提交沿用同一 attemptId（task_start / task_error / upload_submitted 同口径，startCount>1 仍标 retry:true）；换文件（acceptFile 原有重置）、换风格（attemptStyleRef 不匹配即重置）、Start over（reset 重置三者）都另起新尝试，旧回执作废、绝不误用。

### 有界上传会话（同一压缩片段，不盲重传）

- 提交前续查：attemptId 已经发出过（attemptTriesRef 按 id 计数）即先 GET /api/generate?attempt_id=… 询问是否已接收。首次提交不预查：全新随机 id 不可能已被服务器持有，省一次弱网往返；该差异对 voice-flow 透明（首提路径的请求与表单不变）。
- 探针 200 → 已接收：直接取得 job id 转入既有轮询/伴奏阶段，一字节不重传、不建第二个任务、不重复扣额度；404 → 未接收，重发视为普通首提；探针本身不可达 → 证明不了任何事，不据此阻断提交。
- 断线恢复：sendTake 失败（onerror/onabort/120 秒无进展 abort）后，先等网络恢复信号（online / 页面可见，上限 4 秒）再探针，然后续查恢复或重发同一 FormData（同一压缩 File，不重新编码）。每次 press 至多 2 次探针先行的重发（ATTEMPT_MAX_RESENDS）；每个 attempt 全生命周期至多 4 次提交（ATTEMPT_MAX_SUBMITS），超限即停并明确告知（下次点击仍先探针、可恢复已接收的尝试；或重新录音另起新尝试）。最后一发结果未知时，放弃前再多探一次，避免丢掉服务器已建的任务。
- 全程检查 ticket.cancelled：用户取消/换文件/离开立即终止，不自动续传；重复点击被 working 状态与服务器幂等双重拦截。

### 阶段状态（准备/压缩/上传/服务器接收确认）

- .stage-line 新增 data-upload-stage（preparing / compressing / uploading / confirming / recovering），供预览 QA 断言；文案同步区分：preparing = 既有引擎预检（strings.stageChecking）；compressing = 「Compressing the selected clip…」（>2 MiB 编码期间）；uploading = 既有 strings.stageUploading + 实时百分比；confirming = 「Clip sent. Waiting for the server to confirm receipt…」——100% 只表示字节离开本机，绝不显示「已接收」；recovering = 「Connection dropped — asking the server whether the clip already arrived…」。
- 只有服务器返回 job（进入伴奏 chip 1）才算接收确认。确认阶段 20 秒无响应给出诚实提示（连接慢、歌曲保有排队位、可继续等待或检查网络），不谎报失败、不当付费墙；上传阶段 12 秒零进展沿用 strings.uploadSlow。

### 与既有恢复路径的关系（原声 / MP3 两种传输身份分别核对）

- 原声身份（job ID + takeHash）：saveJob/restore、服务器 take 下载字节哈希比对、restoreMix 重选同一录音完成本歌、backingReconnect（750a939 谱系）与 mix-recovery 全部未动；压缩任务确立的「本机 WAV 哈希 = 恢复身份」同样未动。
- 传输身份（attemptId）：只覆盖「提交未拿到确认」这一段的幂等恢复；一旦 job id 确认，后续全部走既有 job 恢复。两条路径不混用：MP3 任务的恢复身份仍是本机原声 WAV 哈希，服务器 take 哈希不匹配即落入既有重选路径。

### 已知边界（如实）

- 409 attempt_conflict（同一 attempt 已被另一会话接收，如同一次失败后登录切换归属）按「未接收」处理并至多重发一次，服务器仍以 409 拒绝并说明；该场景暂走通用错误文案，未做专属提示。
- 服务器已接收但探针与全部重发均不可达时，job 留在服务器由既有超时回收；服务器幂等保证额度不双扣，客户端不自动补建，刷新后也不自动续查（id 仅内存）。

## 检查与未做事项

- build / voice-flow 由运行时与 CI 执行，本任务不自我报告结果；checks/* 未改动。首提路径对 voice-flow 透明：小片段仍直接提交 clip.wav、首次提交前无探针请求、表单字段与轮询不变；新增的探针/重发只在一次提交失败或无确认之后触发。
- 后端幂等接收/恢复/额度安全（GET /api/generate?attempt_id、POST 按 attempt 去重、attempt_id 唯一索引）已随同批任务集成在本基线内；本任务只做客户端，仍未改 backend/api.mjs。
- 未发布、未切流、未触碰生产订单、真实录音、支付配置或敏感日志。
- 仍属同批其他任务：弱网遥测字段细化（到确认耗时、实测传输进度与最后字节/总字节、取消/网络/无进展分类的服务端口径）。本次仅给既有 upload_submitted 增加固定 resend 字段，并在放弃前的 task_error 里带 sends 字段。
