import { useEffect, useRef } from 'react';
import type { ProjectIssue } from './actions';

export function ProjectIssuesDialog({
  issues,
  saved,
  onLocate,
  onClose,
}: {
  issues: ProjectIssue[];
  saved: boolean;
  onLocate: (issue: ProjectIssue) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="工程问题"
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
      style={{
        width: 620,
        maxWidth: '90vw',
        padding: 0,
        border: '1px solid #bcc9da',
        borderRadius: 12,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 16,
          borderBottom: '1px solid #ccd5e0',
        }}
      >
        <strong>{saved ? '工程已保存，请修复以下问题' : '修复问题后才能放映或导出'}</strong>
        <button aria-label="关闭问题窗口" onClick={onClose} style={{ minWidth: 40, minHeight: 40 }}>
          ×
        </button>
      </div>
      <div style={{ maxHeight: '60vh', overflowY: 'auto', padding: 16 }}>
        <p>
          {issues.some((p) => p.slideId)
            ? '已定位到首个问题页。选择下列问题可切换页面并选中相关对象；关闭窗口后可继续修改。'
            : '以下为工程级问题，没有对应页面，当前页面保持不变。'}
        </p>
        <ol>
          {issues.map((issue, index) => (
            <li key={index} style={{ marginBottom: 12 }}>
              {issue.slideId ? (
                <button
                  onClick={() => onLocate(issue)}
                  style={{ textAlign: 'left', whiteSpace: 'normal' }}
                >
                  {issue.message}
                </button>
              ) : (
                issue.message
              )}
            </li>
          ))}
        </ol>
      </div>
    </dialog>
  );
}
