# Next release: demonstration and announcement drafts

These are preparation materials. Publish after testing a real ComfyUI generation run and releasing the new Registry version. Browser UI previews in `docs/assets` use sample records; they are not evidence of GPU generation or performance.

## 45–60 second demonstration

Use a disposable library of 5–10 images and the included Wan 2.2 workflow. Keep move-on-success off. Show the source folder and generated videos without private filenames.

| Time | Show | Explain |
| --- | --- | --- |
| 0–8s | Folder of sources and the Image Ledger panel | Which images already produced a finished video? Keep that progress automatically. |
| 8–18s | Setup & check, bind First Frame and final SaveVideo | Use an existing workflow and choose exactly which image/video count. |
| 18–28s | Select three sources in the gallery and start a batch | One source per run. Pause or stop after the current image. |
| 28–38s | Actual saved video and reduced pending count | A source counts as complete only after the final output is saved. Speed up this section and label it as time-lapse. |
| 38–48s | Cancel one real run; restart ComfyUI; show pending sources | Interrupted sources remain eligible; completed progress survives restart. |
| 48–60s | History playback and an intentional rerun | Find a clip from its original image and rerun a specific source. |

Before recording, verify the exact ComfyUI backend/frontend versions, final video path, completion counts, renamed-copy filtering, and failed-run behavior. Do not promise render-speed improvements: Image Ledger manages submissions and progress, not the generation model's speed.

## 中文发布草稿

**标题：ComfyUI 批量图生视频：记录进度，中断后继续，还能找回原图对应的成片**

图库里有很多原图，跑了一部分后很难记住哪些已经生成过视频。我做了 ComfyUI Image Ledger：用现有 LoadImage 工作流，选择分类或勾选一批图片，逐张生成；最终视频保存成功后才把原图记为完成。

支持批次张数限制、暂停/继续、失败后停止或跳过。已完成的同内容图片改名后仍会被跳过；失败的原图仍可处理。历史页可以查看对应的视频并重跑指定图片。默认不移动已完成原图，记录保存在本地。

演示：[插入实机演示链接]

安装：ComfyUI-Manager 搜索 Image Ledger。

项目：https://github.com/Rona1do/ComfyUI-Image-Ledger

想找几位经常批量跑 I2V 的朋友试用，尤其是多 LoadImage / 多视频保存节点的工作流。反馈时请附 ComfyUI 和前端版本、节点类型，以及卡在哪一步。

## English announcement draft

**Title: Keep progress across ComfyUI I2V batches—and find each clip from its source image**

If you render a folder of images into videos, it is easy to lose track of which sources finished. ComfyUI Image Ledger adds a source gallery and batch controls to an existing LoadImage workflow. Pick a category or select images, run them one at a time, and record completion only after the connected final video is saved.

You can limit a batch, pause/resume, stop after the current image, or skip failed runs. Completed byte-identical copies stay excluded after a rename, interrupted sources remain eligible, and history connects source images to saved clips for playback or reruns. Completion records stay local; moving completed sources is off by default.

Demo: [insert a verified real-run demonstration]

Install through ComfyUI-Manager: search Image Ledger.

Source: https://github.com/Rona1do/ComfyUI-Image-Ledger

I would appreciate feedback from people running I2V libraries, particularly workflows with multiple image loaders or video writers. Please include your ComfyUI/frontend versions and the point where setup or tracking becomes confusing.

## Feedback and distribution

Share the real-run demo and a directly downloadable workflow in relevant ComfyUI communities. Start with a small group of actual batch I2V users. Follow each community's posting rules; avoid repeated identical announcements.

Track GitHub's unique visitors/clones and feedback alongside stars. Ask testers whether they completed a first run unaided, whether completion matched the actual video, and whether they used the extension again after a week. Do not add telemetry to user images or workflows.
