const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
// Only structured media jobs. Never accepts a path, executable, URL or command line from a caller.
exports.createNativeMedia = ({ directory, binaries, progress = () => {} }) => {
  const jobs = new Map();
  let hardwareEncoder;
  const levels = {
    light: [2560, 4000000, 128000],
    balanced: [1920, 2000000, 96000],
    small: [1280, 900000, 64000],
  };
  const executable = (name) =>
    path.join(binaries, name + (process.platform === 'win32' ? '.exe' : ''));
  async function available() {
    try {
      await fs.access(executable('ffmpeg'));
      await fs.access(executable('ffprobe'));
      return true;
    } catch {
      return false;
    }
  }
  function run(name, args, job, onLine, timeoutMs = 30 * 60 * 1000) {
    return new Promise((resolve, reject) => {
      if (job.cancelled) return reject(Error('已取消压缩'));
      const child = spawn(executable(name), args, {
        windowsHide: true,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      job.child = child;
      let out = '',
        err = '',
        pending = '',
        timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill();
      }, timeoutMs);
      child.stdout.on('data', (chunk) => {
        out = (out + chunk).slice(-1048576);
        pending += chunk;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop();
        lines.forEach((l) => onLine?.(l));
      });
      child.stderr.on('data', (chunk) => {
        err = (err + chunk).slice(-8192);
      });
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once('close', (code) => {
        clearTimeout(timer);
        job.child = undefined;
        if (job.cancelled) reject(Error('已取消压缩'));
        else if (timedOut) reject(Error('媒体处理超时'));
        else if (code !== 0) reject(Error('媒体处理失败：' + err.slice(-1200)));
        else resolve(out);
      });
    });
  }
  async function operate(operation, request = {}) {
    if (operation === 'capabilities')
      return {
        version: 1,
        available: await available(),
        operations: ['probe', 'compress', 'cancel'],
        output: ['webm', 'mp4'],
        hardware: hardwareEncoder === undefined ? 'not-tested' : hardwareEncoder || 'software',
      };
    if (operation === 'cancel') {
      const job = jobs.get(request.id);
      if (job) {
        job.cancelled = true;
        job.child?.kill();
      }
      return { cancelled: !!job };
    }
    if (!['probe', 'compress'].includes(operation)) throw Error('未知媒体操作');
    if (typeof request.id !== 'string' || !/^[\w-]{1,80}$/.test(request.id) || jobs.has(request.id))
      throw Error('媒体任务编号无效或重复');
    if (jobs.size >= 1) throw Error('已有媒体任务正在处理，请稍后重试');
    const match =
      typeof request.src === 'string' &&
      /^data:(audio|video)\/[\w.+-]+;base64,([A-Za-z0-9+/=\r\n]+)$/.exec(request.src);
    if (!match || request.src.length > 1400000000) throw Error('只允许不超过1024MB的内嵌音视频');
    const data = Buffer.from(match[2], 'base64');
    if (!data.length || data.length > 1024 ** 3) throw Error('媒体大小无效');
    if (operation === 'compress' && !Object.hasOwn(levels, request.level))
      throw Error('压缩等级无效');
    const job = { cancelled: false },
      id = request.id;
    jobs.set(id, job);
    let temporary;
    try {
      if (!(await available())) throw Error('未安装离线 FFmpeg：请安装经过验证的运行库');
      if (job.cancelled) throw Error('已取消压缩');
      await fs.mkdir(directory, { recursive: true });
      temporary = await fs.mkdtemp(path.join(directory, 'job-'));
      const input = path.join(temporary, 'input');
      await fs.writeFile(input, data);
      const metadata = JSON.parse(
        await run(
          'ffprobe',
          [
            '-v',
            'error',
            '-protocol_whitelist',
            'file,pipe',
            '-format_whitelist',
            'mov,matroska,webm,mp3,wav,ogg,flac,aac,avi',
            '-show_format',
            '-show_streams',
            '-of',
            'json',
            input,
          ],
          job,
        ),
      );
      const duration = Number(metadata.format?.duration);
      const streams = metadata.streams ?? [];
      const video = streams.some((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        !streams.some((s) => ['audio', 'video'].includes(s.codec_type))
      )
        throw Error('媒体时长或流无效');
      const info = {
        duration,
        streams: streams.map((s) => ({
          type: s.codec_type,
          codec: s.codec_name,
          width: s.width,
          height: s.height,
          sampleRate: s.sample_rate,
        })),
      };
      if (operation === 'probe') return info;
      if (request.hardware !== undefined && !['auto', 'off'].includes(request.hardware))
        throw Error('硬件选项无效');
      if (video && request.hardware !== 'off' && hardwareEncoder === undefined) {
        hardwareEncoder = null;
        for (const encoder of ['h264_nvenc', 'h264_qsv', 'h264_amf']) {
          try {
            await run(
              'ffmpeg',
              [
                '-nostdin',
                '-v',
                'error',
                '-f',
                'lavfi',
                '-i',
                'color=c=black:s=128x128:r=10:d=0.1',
                '-frames:v',
                '1',
                '-c:v',
                encoder,
                '-f',
                'null',
                '-',
              ],
              job,
              undefined,
              8000,
            );
            hardwareEncoder = encoder;
            break;
          } catch (error) {
            if (job.cancelled) throw error;
          }
        }
      }
      let encoder =
        video && request.hardware !== 'off' && hardwareEncoder ? hardwareEncoder : 'libvpx';
      let extension = video && encoder !== 'libvpx' ? 'mp4' : 'webm';
      const fingerprint = await fs.stat(executable('ffmpeg'));
      const key = createHash('sha256')
        .update(data)
        .update(
          JSON.stringify([
            request.level,
            fingerprint.size,
            fingerprint.mtimeMs,
            'media-v2',
            encoder,
          ]),
        )
        .digest('hex');
      let cached = path.join(directory, key + '.' + extension);
      let output = path.join(temporary, 'output.' + extension);
      let bytes,
        hit = false;
      try {
        bytes = await fs.readFile(cached);
        hit = true;
      } catch {}
      if (!bytes) {
        const [side, bitrate, audio] = levels[request.level];
        const encode = async () => {
          const args = [
            '-nostdin',
            '-v',
            'error',
            '-protocol_whitelist',
            'file,pipe',
            '-format_whitelist',
            'mov,matroska,webm,mp3,wav,ogg,flac,aac,avi',
            '-i',
            input,
            '-map_metadata',
            '-1',
          ];
          if (video) {
            args.push(
              '-map',
              '0:v:0',
              '-map',
              '0:a:0?',
              '-vf',
              `scale=w='min(${side},iw)':h='min(${side},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
              '-c:v',
              encoder,
            );
            if (encoder === 'libvpx') args.push('-deadline', 'realtime', '-cpu-used', '6');
            args.push('-b:v', String(bitrate), '-pix_fmt', 'yuv420p');
          } else args.push('-map', '0:a:0', '-vn');
          args.push(
            '-c:a',
            extension === 'mp4' ? 'aac' : 'libopus',
            '-b:a',
            String(audio),
            '-threads',
            '2',
            '-progress',
            'pipe:1',
            '-nostats',
          );
          if (extension === 'mp4') args.push('-movflags', '+faststart');
          args.push('-y', output);
          await run('ffmpeg', args, job, (line) => {
            if (line.startsWith('out_time_us='))
              progress({
                id,
                progress: Math.min(0.99, Math.max(0, Number(line.slice(12)) / 1e6 / duration)),
                encoder,
              });
          });
        };
        try {
          await encode();
        } catch (error) {
          if (job.cancelled || extension !== 'mp4') throw error;
          hardwareEncoder = null;
          encoder = 'libvpx';
          extension = 'webm';
          cached = path.join(directory, key + '.webm');
          output = path.join(temporary, 'output.webm');
          await encode();
        }
        if ((await fs.stat(output)).size > 1024 ** 3) throw Error('压缩输出超过1024MB');
        if (job.cancelled) throw Error('已取消压缩');
        bytes = await fs.readFile(output);
        // Bounded disk cache; originals and project data are never modified.
        const entries = (await fs.readdir(directory)).filter((n) =>
          /^[a-f0-9]{64}\.(webm|mp4)$/.test(n),
        );
        const records = await Promise.all(
          entries.map(async (name) => ({ name, stat: await fs.stat(path.join(directory, name)) })),
        );
        let total = records.reduce((sum, r) => sum + r.stat.size, 0) + bytes.length;
        for (const r of records.sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs)) {
          if (total <= 1024 ** 3) break;
          await fs.unlink(path.join(directory, r.name));
          total -= r.stat.size;
        }
        if (bytes.length <= 1024 ** 3) await fs.writeFile(cached, bytes);
      }
      if (job.cancelled) throw Error('已取消压缩');
      progress({ id, progress: 1 });
      return {
        ...info,
        src: `data:${video ? 'video' : 'audio'}/${extension};base64,${bytes.toString('base64')}`,
        cached: hit,
        bytes: bytes.length,
        encoder: video ? encoder : 'libopus',
      };
    } finally {
      jobs.delete(id);
      if (temporary) await fs.rm(temporary, { recursive: true, force: true });
    }
  }
  return {
    operate,
    dispose() {
      for (const job of jobs.values()) {
        job.cancelled = true;
        job.child?.kill();
      }
    },
  };
};
