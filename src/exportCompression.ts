import type { Project } from './model.js';
import { resourceInventory } from './resources.js';
import {transcode,type CompressionLevel} from './htmlImport/mediaTranscode';
export {transcode,compressionLevels,type CompressionLevel} from './htmlImport/mediaTranscode';
export async function compressedExportCopy(
  project: Project,
  sources: string[],
  level: CompressionLevel,
  signal: AbortSignal,
  report: (name: string, progress: number) => void,
) {
  let copy = structuredClone(project);
  const results: { name: string; before: number; after: number; status: string }[] = [];
  const rows = resourceInventory(project).filter((r) => sources.includes(r.src));
  for (const row of rows) {
    if (row.src.startsWith('data:image/')) {
      const bytes = atob(row.src.slice(row.src.indexOf(',') + 1));
      if (
        /^data:image\/(gif|svg\+xml)/.test(row.src) ||
        bytes.includes('acTL') ||
        bytes.includes('ANIM')
      ) {
        results.push({
          name: row.name,
          before: row.bytes,
          after: row.bytes,
          status: '保留动态图像或矢量原素材',
        });
        report(row.name, 1);
        continue;
      }
    }
    if (signal.aborted) throw Error('已取消压缩');
    report(row.name, 0);
    const result = await transcode(row.src, level, signal, (p) => report(row.name, p));
    if (signal.aborted) throw Error('已取消压缩');
    const bytes = Math.floor((result.slice(result.indexOf(',') + 1).length * 3) / 4);
    const keep = bytes >= row.bytes;
    if (!keep) {
      for (const [id, src] of Object.entries(copy.assets))
        if (src === row.src) {
          copy.assets[id] = result;
          if (copy.assetMetadata) delete copy.assetMetadata[id];
        }
      for (const slide of copy.slides)
        for (const e of slide.elements) if (e.props.src === row.src) e.props.src = result;
    }
    results.push({
      name: row.name,
      before: row.bytes,
      after: keep ? row.bytes : bytes,
      status: keep ? '压缩未变小，保留原素材' : '已压缩',
    });
    report(row.name, 1);
  }
  return { project: copy, results };
}
