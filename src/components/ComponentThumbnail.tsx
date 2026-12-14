import { useMemo } from 'react';
import { createProject } from '../model';
import { instantiate } from './resolve';
import type { ComponentEntry } from './model';
import { ComponentProjectContext, ComponentView } from './ComponentView';
export function ComponentThumbnail({ entry }: { entry: ComponentEntry }) {
  const result = useMemo(() => {
    try {
      return instantiate(createProject(), entry.definition, {}, entry.assets);
    } catch {
      return undefined;
    }
  }, [entry]);
  if (!result) return <span>预览不可用</span>;
  const scale = Math.min(120 / entry.definition.size.width, 80 / entry.definition.size.height);
  return (
    <div
      role="img"
      aria-label={entry.definition.name + '预览'}
      style={{
        width: 120,
        height: 80,
        overflow: 'hidden',
        position: 'relative',
        background: '#f5f5f5',
        pointerEvents: 'none',
      }}
    >
      <ComponentProjectContext.Provider value={result.project}>
        <div
          style={{
            width: entry.definition.size.width,
            height: entry.definition.size.height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            position: 'absolute',
            left: (120 - entry.definition.size.width * scale) / 2,
            top: (80 - entry.definition.size.height * scale) / 2,
          }}
        >
          <ComponentView thumbnail element={result.element} />
        </div>
      </ComponentProjectContext.Provider>
    </div>
  );
}
