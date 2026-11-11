# 光络云 Logo 生长动画

[![光络云 Logo 生长动画演示](成片/光络云-Logo生长动画-预览.gif)](成片/光络云-Logo生长动画-1080p-25fps.mp4)

<sub>动图预览（960 × 540，自动循环）· 点击查看 1920 × 1080 · 25fps 视频</sub>

展会宣传片结尾用的 Logo 辅助线生长动画：16:9、浅底网格、无文字、无声，时长 10 秒。

网格展开 → 三个等大正圆成形 → 内圆与起笔、收笔弧 → 字母 G 的构建圆 → 沿辅助线描出轮廓 → 品牌色顺着笔画生长 → 辅助线退场 → 成品停留约 2 秒。动画里的每个圆、每条切线都由标志的规范参数计算得出，最后一帧就是标准 Logo。

标志的网格 + 正圆重建、规范构建图与规格说明在另一个仓库 [20261111---glorycloud_logo_Draw](https://github.com/Jarvis126/20261111---glorycloud_logo_Draw)。

## 获取

克隆仓库，或在 GitHub 页面点 Code → Download ZIP 下载后解压。仓库结构与本地交付文件夹「光络云 Logo 生长动画」完全一致，可以直接放进设计资料目录。

## 文件

| 文件 | 说明 |
| --- | --- |
| `光络云-Logo生长动画.html` | 网页播放器（单文件，双击即可离线打开），可播放、暂停、导出视频 |
| `成片/光络云-Logo生长动画-4K-30fps.mp4` | 3840 × 2160 · 30fps · 10 秒 · 无声 |
| `成片/光络云-Logo生长动画-1080p-60fps.mp4` | 1920 × 1080 · 60fps · 10 秒 · 无声 |
| `成片/光络云-Logo生长动画-1080p-25fps.mp4` | 1920 × 1080 · 25fps · 10 秒 · 无声（由播放器"导出视频"得到，适合 25fps 剪辑时间线） |
| `成片/光络云-Logo生长动画-预览.gif` | 960 × 540 动图预览，即本页顶部的演示，也可直接用于聊天、文档 |
| `源码/` | 生成动画的全部代码，修改后可重新构建播放器和成片 |

成片为 H.264、BT.709 标准范围，可直接导入 Premiere、Final Cut、剪映等软件。

## 播放与导出

- 点击画面或按空格：播放 / 暂停；拖动进度条定位；← → 逐 0.1 秒（按住 Shift 为 1 秒）；L 循环；F 全屏。
- 点"导出视频"：可选 1920 × 1080 或 3840 × 2160，帧率 25 / 30 / 60，在浏览器本地逐帧渲染并下载 MP4，不上传任何数据。需要新版 Chrome、Edge 或 Safari 16.4 以上。剪辑时间线是 25fps 时请选 25。

## 嵌入网页 / 展会大屏

把 `光络云-Logo生长动画.html` 放到网站上后：

```html
<iframe src="光络云-Logo生长动画.html?autoplay=1&loop=1&controls=0"
        style="width:100%;aspect-ratio:16/9;border:0" allow="fullscreen" title="光络云 Logo 生长动画"></iframe>
```

| 参数 | 作用 |
| --- | --- |
| `autoplay=1` | 打开即播放（默认开启，`autoplay=0` 关闭） |
| `loop=1` | 循环播放 |
| `controls=0` | 隐藏控制条，画面铺满，适合展会大屏全屏循环 |
| `t=秒数` | 从指定时间开始 |

## 修改与重新构建（开发者）

需要 Node.js 18 以上；渲染成片另需 Chrome 与 ffmpeg。依赖版本已锁定，重新构建的结果与仓库中的文件逐字节一致。

```bash
cd 源码
npm install
npm run build    # 重新生成 ../光络云-Logo生长动画.html
npm run video    # 重新渲染 ../成片/ 下的 4K 30fps 与 1080p 60fps 两个 MP4（约 2–3 分钟）
```

25fps 版本用播放器"导出视频"（1920 × 1080 · 25）得到；顶部动图由它转换而来：

```bash
ffmpeg -i 成片/光络云-Logo生长动画-1080p-25fps.mp4 \
  -vf "fps=25,scale=960:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle" \
  -loop 0 成片/光络云-Logo生长动画-预览.gif
```

| 想改的内容 | 位置 |
| --- | --- |
| 时间轴（每个圆何时出现、画多久） | `源码/src/anim/scene.js` 中的 `cues`、`outlineCue`、`brushes`、`FADE` |
| 缓动曲线 | `源码/src/anim/easing.js` |
| 底色、线条颜色与粗细 | `源码/src/anim/scene.js` 中的 `PALETTE` 与各处 `stroke-width` |
| 总时长 | `源码/src/anim/scene.js` 中的 `DURATION` |

网页播放、浏览器导出和 `npm run video` 渲染共用同一个"时间 → 画面"函数（`frameSVG` / `mountScene`），三者画面逐帧一致。

`源码/src/` 下的 `geom.js`、`model.js`、`construction.js`、`render.js`、`svg.js` 是标志几何模块，拷贝自 [20261111---glorycloud_logo_Draw](https://github.com/Jarvis126/20261111---glorycloud_logo_Draw) 的 `src/`。标志规范调整后，请把这 5 个文件同步过来再重新构建，动画就会跟着更新。
