import { useEffect, useState } from 'react';
export function ComponentModelSettings() {
  const [config, setConfig] = useState({
      endpoint: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      provider: 'deepseek',
      imageModel: '',
      keyConfigured: false,
    }),
    [key, setKey] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [models, setModels] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    void window.openclass?.ai?.('config').then((r) => {
      if (active && r.ok) setConfig(r.data);
    });
    return () => {
      active = false;
    };
  }, []);
  const run = async (op: 'configure' | 'probe' | 'models') => {
    setBusy(true);
    try {
      const r = await window.openclass?.ai?.(
        op,
        op === 'configure'
          ? {
              endpoint: config.endpoint,
              model: config.model,
              provider: config.provider,
              imageModel: config.imageModel ?? '',
              ...(key ? { key } : {}),
            }
          : undefined,
      );
      if (!r?.ok)
        throw Error(r?.error?.message ?? '连接模型需要Electron桌面版；半自动方式不需密钥');
      if (op === 'configure') {
        setConfig(r.data);
        setKey('');
        setMessage('配置已保存，与AI辅助共用。');
      } else if (op === 'models') {
        setModels(r.data.models);
        setMessage('模型列表已更新。');
      } else setMessage('连接及结构化响应测试通过。');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <details open>
      <summary>模型连接设置</summary>
      <fieldset disabled={busy}>
        <p>与AI辅助编辑共用配置。更改后先保存，再测试连接。密钥不进入组件文件。</p>
        <label>
          服务
          <select
            aria-label="组件模型服务"
            value={config.provider}
            onChange={(e) => setConfig({ ...config, provider: e.target.value })}
          >
            <option value="deepseek">DeepSeek</option>
            <option value="compatible">兼容 Chat Completions</option>
          </select>
        </label>
        <label>
          服务地址
          <input
            aria-label="组件模型地址"
            value={config.endpoint}
            onChange={(e) => setConfig({ ...config, endpoint: e.target.value })}
          />
        </label>
        <label>
          模型ID
          <input
            aria-label="组件模型ID"
            list="component-model-ids"
            value={config.model}
            onChange={(e) => setConfig({ ...config, model: e.target.value })}
          />
          <datalist id="component-model-ids">
            {models.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </label>
        <label>
          API Key
          <input
            aria-label="组件模型密钥"
            type="password"
            autoComplete="off"
            value={key}
            placeholder={config.keyConfigured ? '已保存，留空保留' : '填写API Key'}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <button onClick={() => void run('configure')}>保存组件模型配置</button>
        <button onClick={() => void run('probe')}>测试组件模型连接</button>
        <button onClick={() => void run('models')}>读取组件模型列表</button>
      </fieldset>
      <p aria-live="polite">{message}</p>
    </details>
  );
}
