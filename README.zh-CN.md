# ComfyUI Image Ledger（原图台账）

[English](README.md) · [安全策略](SECURITY.md) · [参与贡献](CONTRIBUTING.md)

**批量跑图生视频，记住进度，也能找到每张原图对应的成片。**

选择一个分类或在图库中多选图片，用现有的 `LoadImage` 工作流逐张生成视频。只有连接到原图的最终视频保存成功，Image Ledger 才记为完成；失败的图片仍可继续处理。记录跨工作流共享，重启 ComfyUI 后仍然保留。

> **v0.3.0** 新增分类/多选批量运行、工作流绑定和原图/视频历史。**默认不移动已完成原图**。本版本已通过 Python 与中英文浏览器自动化测试，尚未在真实 ComfyUI/GPU 环境中验证视频生成。

![支持搜索、多选和大图预览的原图库](docs/assets/gallery-zh.png)

<details><summary>查看全局面板与批量控制</summary>

![全局原图台账面板](docs/assets/global-panel-zh.png)

</details>

<sub>截图来自当前界面的浏览器测试，使用示例记录和示意缩略图，不代表已验证的 GPU 生成功能。</sub>

## 能帮你做什么

- **批量运行分类或多选图片**：限制张数、暂停/继续、本张结束后停止，失败时停止或跳过。
- **按内容记住进度**：改名复制的已完成图片不会再入选；旧文件名换成新内容后仍可处理。字节完全相同的副本视为同一原图。
- **沿用现有工作流**：通过「设置与检查」绑定源图与最终视频保存节点，无需增加台账节点。
- **浏览大图库**：分页、路径搜索、文件名自然排序/时间排序、多选、左右方向键预览。
- **找到原图对应的成片**：历史页内播放视频、重跑指定图片、清除完成标记。
- **本地保存记录**：SQLite 台账、哈希和缩略图缓存，无账号、遥测或云端上传；移动归档和撤销是可选操作。

## 安装

**ComfyUI-Manager（推荐）：** 打开 Manager → Custom Nodes Manager，搜索 **Image Ledger**，安装后重启 ComfyUI。

**comfy-cli：**

```bash
comfy node install comfyui-image-ledger
```

**手动安装：** 把仓库克隆到 `ComfyUI/custom_nodes` 后重启 ComfyUI：

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/Rona1do/ComfyUI-Image-Ledger.git
```

无需额外安装 Python 包。SQLite、Pillow 和 aiohttp 均由 ComfyUI 环境提供；旧视频补录会优先复用 VideoHelperSuite 或 `imageio-ffmpeg` 的 FFmpeg。

## 最快上手：全局模式

1. 把原图放在 `ComfyUI/input/AI`。子目录作为分类，直接放在 `AI` 下的图片显示为「图库根目录」。也可以通过 input 下的目录链接，接入其他磁盘上的图库。
2. 打开已有图生视频工作流，或导入附带的 [Wan 2.2 示例](example_workflows/Image%20Ledger%20-%20Wan%202.2%205B%20I2V.json)。模型和依赖见 [示例说明](example_workflows/README.md)。
3. 点击右下角「设置与检查」，填写 input 下的图库相对目录，指定源图 `LoadImage` 和最终视频保存节点，点击「保存并检查」。节点绑定会随工作流 JSON 保存。
4. 选择分类，打开图库预览一张图片，点击「用这张跑」；也可以随机抽图后运行。
5. 成片确认保存后，该原图退出待处理列表。到「原图与成片记录」查看视频或重跑指定原图。

自动匹配只使用唯一明确的源图节点，会优先识别 `first frame`、`源图`、`原图`、`首帧`，忽略末帧与遮罩。多个候选源图或多个视频保存节点时，请显式绑定。与源图没有连接关系的视频不会作为完成依据。

## 批量运行

- **运行分类**：设置张数限制（默认 10，0 表示全部待处理），点击「运行本分类」。
- **运行多选**：在图库里跨页勾选图片，然后点击「运行选中」。分类张数限制不会截断这份明确选择。
- **失败策略**：默认停止批次，也可以选择跳过并继续。失败、取消、没有可验证成片的任务不算成功。
- **暂停与停止**：已提交的一张会继续执行，暂停后不再提交下一张；「本张后停止」不会中断其他 ComfyUI 任务。

批次固定使用启动时的工作流，后续切换工作流不会改变这一批的生成参数。每次只提交一张，后台确认记账后才继续。请保持此浏览器页面打开。断线且提交结果不明确时，批次暂停并保留原任务编号；继续时先查询原任务，不重复提交。刷新页面会丢弃尚未提交的批次计划，但完成记录仍在，可以重新运行剩余原图。

## 完成记录与历史

图库会按内容哈希排除已完成和已预留的原图。面板提交，以及能明确识别源图和成片节点的完整视频工作流提交，会通过事务预留原图，拒绝重复排队。「重跑」和 ComfyUI 手动 Run 允许再次处理已完成图片，但同一内容不能同时有另一份预留任务。重启 ComfyUI 会恢复未完成的预留；排队预留也会在 24 小时后过期。

自动记账默认要求最终视频至少 **50,000 字节**，可在本地 settings.json 中通过 `min_video_bytes` 调整。它验证保存的输出文件，不判断视频效果，也不保证完整解码验证。

历史保留原图与视频的关联，包括重跑。「清除完成标记」保留视频与历史，并让留在图库中的原图重新可选。已归档文件不会自动移回；可以在历史页重跑，或自行移回图库。原图丢失或内容改变时会显示不可用，不会拿另一张同名图替代。

## 文件移动是可选功能

默认只记账，不移动文件。跑过的原图会留在原处，但浏览和随机抽都会跳过它们。需要自动归档时，在以下位置明确开启：

`Settings → Image Ledger → Global tracking → Move source`

开启后，`input/AI/portraits/001.png` 会移动到 `input/AI/portraits/_used/001.png`。

“效果不佳 / Reject”会移动到 `_used/_rejected`。面板可以撤销最近一次操作。对重要图库开启前，建议先用少量备份文件验证。

## 高级模式：节点式精确记账

```text
Image Ledger · Visual Queue.image
    → 原图生视频流程
    → VHS_VideoCombine.Filenames
    → Image Ledger · Commit Finished Video.filenames

Image Ledger · Visual Queue.job_ticket
    → Image Ledger · Commit Finished Video.job_ticket
```

Commit 节点只有在最终视频位于 ComfyUI output、文件存在且非空时才提交完成状态。请把它放在最终视频保存节点之后、清理节点之前。

## 数据与隐私

运行数据不写进项目目录：

```text
ComfyUI/user/default/image_ledger/ledger.sqlite3
ComfyUI/user/default/image_ledger/settings.json
ComfyUI/user/default/image_ledger/thumbs/
```

可用 `COMFYUI_IMAGE_LEDGER_DIR` 改数据目录，用 `COMFYUI_IMAGE_LEDGER_FFMPEG` 指定 FFmpeg。

项目没有遥测、登录或云端上传。它只读取 ComfyUI input/output 范围内的文件，写本地 SQLite 与缩略图缓存，并在用户明确开启后移动源图。

## 已知限制

- 推荐 Python 3.10+ 和近期版本的 ComfyUI。
- 原图库必须位于 `ComfyUI/input` 下（可以用目录链接指向任意位置），默认是 `input/AI`。
- 按文件字节去重，不做视觉相似度去重。重新编码同一图片会视为新内容。首次索引需要读取文件，之后复用大小/修改时间缓存。
- 自动记账需要工作流成功，并有连接到源图的成片输出。第三方视频保存节点需提供兼容的历史信息；必要时使用高级台账节点。
- 旧视频只有保留兼容的 prompt metadata 才能恢复原图。
- ComfyUI 内部执行接口可能变化；反馈兼容问题时请附 ComfyUI 版本或提交日期。

测试命令和提交流程见 [CONTRIBUTING.md](CONTRIBUTING.md)，后续计划见 [ROADMAP.md](ROADMAP.md)，演示脚本和中英文推广草稿见 [发布材料](docs/LAUNCH.md)。

## 许可证

[MIT](LICENSE)。ComfyUI 是独立项目，本仓库不包含 ComfyUI 本体。
