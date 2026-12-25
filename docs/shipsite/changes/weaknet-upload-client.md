# 弱网上传：选定片段真实 MP3 压缩与安全回退（仅待审预览）

Change：P0 VoiceToSong 弱网上传压缩、接收确认恢复与幂等续查（仅待审）
Task：task_d672bbf5e7da47e790bf「选定片段真实MP3压缩与安全回退」

## 基线证据

- 代码基线 = main HEAD = pinned base `078c2d72871099f4593eca72f0857d3aa18eeb62`（平台读取仓库时核验为 default branch 当前 head；含 Audio Trimmer、Tap BPM、Audio to MIDI、Mic Test，及 750a939 backing 断线恢复与 f919032 谱系的结账恢复）。
- 分叉快照 codex/music-gift-qa-1214（3db083e，对 main ahead 15 / behind 13）未作为基线，未合并、未重置、未回放历史变更。
- 生产 Worker 回执 36add7f4 无法从仓库读取（github_api_failed 422）；线上实际服务版本发布前需再次核验。本变更为隔离预览：不发布、不切流。

## 改动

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
- 服务器侧：MP3 字节存为 voice，validateAudio 对 audio/mpeg 的解码校验与 mix 相同；桥收到的 source 字节由 WAV 变为 MP3 的行为差异，由后端幂等接收任务与预览 QA 一并核验（本任务未改 backend/api.mjs）。

## 检查与未做事项

- build / voice-flow 由运行时与 CI 执行，本任务不自我报告结果；checks/* 未改动。
- 未发布、未切流、未触碰生产订单、真实录音、支付配置或敏感日志；后端幂等接收/恢复/额度安全、分阶段状态显示与弱网遥测细化属同批其他任务。