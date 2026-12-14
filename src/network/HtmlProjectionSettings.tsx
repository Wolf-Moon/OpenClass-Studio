import { LIMITS } from '../projectValidation';
import { HtmlResourceRepair } from '../teaching/HtmlResourceRepair';
import { defaultPopup } from '../popup';
import { useState } from 'react';
import type { Project } from '../model';
import type { TeachingWidget } from '../teaching/widgets';
import { importWebPackage } from '../teaching/webPackage';
export function HtmlProjectionSettings({
  project,
  value,
  onChange,
}: {
  project: Project;
  value: TeachingWidget;
  onChange: (
    v: TeachingWidget,
    assets?: Record<string, string>,
    assetNames?: Record<string, string>,
  ) => unknown;
}) {
  const [error, setError] = useState('');
  return (
    <fieldset>
      <legend>投射网页</legend>
      <label>
        已导入网页
        <select
          aria-label="投射网页素材"
          value={value.assetId || ''}
          onChange={(e) =>
            onChange({ ...value, url: undefined, assetId: e.target.value || undefined })
          }
        >
          <option value="">请选择网页</option>
          {Object.entries(project.assets)
            .filter(([, v]) => v.startsWith('data:text/html;'))
            .map(([id]) => (
              <option key={id} value={id}>
                {project.assetNames?.[id] || '网页素材'}
              </option>
            ))}
        </select>
      </label>
      <label>
        导入HTML或网页ZIP
        <input
          type="file"
          accept=".html,.htm,.zip"
          ref={(n) => {
            if (n) n.oncancel = (e) => e.stopPropagation();
          }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              let src: string;
              if (/\.zip$/i.test(f.name)) {
                const result = await importWebPackage(f);
                src = result.src;
              } else {
                const bytes = new Uint8Array(await f.arrayBuffer());
                let raw = '';
                for (let i = 0; i < bytes.length; i += 8192)
                  raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
                src = 'data:text/html;base64,' + btoa(raw);
              }
              if ((await (await fetch(src)).blob()).size > LIMITS.total)
                throw Error('投射网页超过1024 MiB，请先压缩内嵌素材');
              const id = 'html-' + crypto.randomUUID();
              const result = onChange(
                { ...value, url: undefined, assetId: id },
                { [id]: src },
                { [id]: f.name },
              );
              if (typeof result === 'string') throw Error(result);
              setError('');
            } catch (err) {
              setError(String(err));
            }
          }}
        />
      </label>
      <HtmlResourceRepair src={project.assets[value.assetId||'']} maxBytes={LIMITS.total} onApply={src=>{
        const id='html-'+crypto.randomUUID();return onChange({...value,assetId:id,url:undefined},{[id]:src},{[id]:project.assetNames?.[value.assetId||'']||'补齐后的网页.html'});
      }}/>
      <label>
        <input type="checkbox" checked={!!value.popup?.borderless}
          onChange={(e) => onChange({ ...value, popup: { ...defaultPopup, ...value.popup, borderless: e.target.checked, closeOutside: true } })} />
        无边框弹窗（隐藏标题栏，点击弹窗外关闭）
      </label>
      <p>学生可以滚动查看长网页，关闭后可通过“重新连接投射”再次打开。重新连接会重新加载网页。</p>
      <p>
        支持本地单文件HTML，或已打包为单文件的网页ZIP。图片、脚本等应随网页内嵌；外部网站与远程资源不会通过服务器代理。学生各自操作，不共享网页内部状态。
      </p>
      <p role="status">{error}</p>
    </fieldset>
  );
}
