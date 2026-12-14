import { useEffect, useState } from 'react';
import { libraryRead, type LibraryEntry } from './storage';
import { validateAnimationPackage, type AnimationPackage } from './animations';
export function useAnimationPackages() {
  const [rows, setRows] = useState<LibraryEntry<AnimationPackage>[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const reload = () => {
      void libraryRead<AnimationPackage>('animations')
        .then((r) => {
          if (active) {
            const invalid: string[] = [];
            setRows(
              r.filter((row) => {
                try {
                  validateAnimationPackage(row.item);
                  return true;
                } catch {
                  invalid.push(row.item?.name ?? row.id);
                  return false;
                }
              }),
            );
            setError(
              invalid.length
                ? '以下动画包格式无效，已保留原文件但未列为可用动画：' + invalid.join('、')
                : '',
            );
          }
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    };
    reload();
    window.addEventListener('openclass-resource-library-changed', reload);
    window.addEventListener('focus', reload);
    return () => {
      active = false;
      window.removeEventListener('openclass-resource-library-changed', reload);
      window.removeEventListener('focus', reload);
    };
  }, []);
  return { rows, error };
}
