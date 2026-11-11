// 浏览器内导出 MP4：逐帧把同一份 SVG 画面栅格化到 canvas，经 WebCodecs（H.264）编码，mp4-muxer 封装。
// 全程在本地完成，不上传任何数据。

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { frameSVG, DURATION, W, H } from './scene.js';

const LEVELS = [
  // [最大宏块数/秒, 帧大小(宏块), codec]
  [245760, 8192, 'avc1.640028'], // 4.0
  [522240, 8704, 'avc1.64002A'], // 4.2
  [589824, 22080, 'avc1.640032'], // 5.0
  [983040, 36864, 'avc1.640033'], // 5.1
  [2073600, 36864, 'avc1.640034'], // 5.2
];

export const exportSupported = () => typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoFrame' in window;

async function pickConfig(width, height, fps, bitrate) {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  const cands = LEVELS.filter(([rate, size]) => mbs <= size && mbs * fps <= rate).map((l) => l[2]);
  for (const codec of [...cands, 'avc1.640034', 'avc1.4D0034', 'avc1.42003E']) {
    const cfg = { codec, width, height, bitrate, framerate: fps, avc: { format: 'avc' }, latencyMode: 'quality', bitrateMode: 'variable' };
    try {
      const s = await VideoEncoder.isConfigSupported(cfg);
      if (s.supported) return cfg;
    } catch { /* 尝试下一个 */ }
  }
  return null;
}

const BT709 = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

// 浏览器编码器默认输出全范围 YUV 并标记为 sRGB 传递函数，剪辑软件和播放器常按标准范围解读导致偏灰。
// 这里按 BT.709 标准范围（16–235）自行转换为 I420，与离线成片的色彩规格一致。
function rgbaToI420(rgba, w, h, out) {
  const ySize = w * h, cw = w >> 1;
  const U = ySize, V = ySize + (ySize >> 2);
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      let rs = 0, gs = 0, bs = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const i = ((y + dy) * w + x + dx) * 4;
          const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
          out[(y + dy) * w + x + dx] = (16 + (46.559 * r + 156.629 * g + 15.812 * b) / 255 + 0.5) | 0;
          rs += r; gs += g; bs += b;
        }
      }
      const r = rs / 4, g = gs / 4, b = bs / 4;
      const c = (y >> 1) * cw + (x >> 1);
      out[U + c] = (128 + (-25.664 * r - 86.336 * g + 112 * b) / 255 + 0.5) | 0;
      out[V + c] = (128 + (112 * r - 101.730 * g - 10.270 * b) / 255 + 0.5) | 0;
    }
  }
  return out;
}

/**
 * 导出视频。onProgress({ frame, total, elapsed })；signal.aborted 为 true 时中止。
 * 返回 Blob（video/mp4）。
 */
export async function exportMP4({ width = W, height = H, fps = 30, duration = DURATION, onProgress = () => {}, signal = {} } = {}) {
  if (!exportSupported()) throw new Error('当前浏览器不支持 WebCodecs 视频编码，请使用新版 Chrome、Edge 或 Safari 16.4 以上');
  const bitrate = width >= 3000 ? 45e6 : 16e6;
  const cfg = await pickConfig(width, height, fps, bitrate);
  if (!cfg) throw new Error(`当前浏览器无法以 H.264 编码 ${width} × ${height} @ ${fps}fps`);

  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta && meta.decoderConfig) meta.decoderConfig.colorSpace = BT709;
      muxer.addVideoChunk(chunk, meta);
    },
    error: (e) => { failure = e; },
  });
  encoder.configure(cfg);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const yuv = new Uint8Array(width * height * 1.5);
  // 1080p 以 2 倍尺寸栅格化再缩小，细线更干净
  const ss = width < 3000 ? 2 : 1;
  const img = new Image();
  const total = Math.round(duration * fps);
  const t0 = performance.now();
  try {
    for (let i = 0; i < total; i++) {
      if (signal.aborted) throw new DOMException('已取消', 'AbortError');
      if (failure) throw failure;
      const svg = frameSVG(i / fps, { width: width * ss, height: height * ss });
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      ctx.drawImage(img, 0, 0, width, height);
      rgbaToI420(ctx.getImageData(0, 0, width, height).data, width, height, yuv);
      const frame = new VideoFrame(yuv, {
        format: 'I420', codedWidth: width, codedHeight: height, colorSpace: BT709,
        timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps),
      });
      encoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 2));
      onProgress({ frame: i + 1, total, elapsed: (performance.now() - t0) / 1000 });
    }
    await encoder.flush();
    if (failure) throw failure;
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
