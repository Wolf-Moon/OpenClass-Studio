/** Host-owned memory, one store per exported player document. Never persisted to project/storage. */
export function createComponentSessionState() {
  const scopes = new Map<string, Map<string, { value: unknown; bytes: number }>>();
  let total = 0;
  return (scope: string, operation: string, payload: any = {}) => {
    if (!scope) throw Error('组件实例标识缺失');
    const entries = scopes.get(scope) ?? new Map();
    if (operation === 'stateClear') {
      for (const item of entries.values()) total -= item.bytes;
      scopes.delete(scope); return true;
    }
    const key = payload?.key;
    if (typeof key !== 'string' || !key.length || key.length > 80) throw Error('状态键须为1至80个字符');
    if (operation === 'stateRead') return entries.has(key) ? structuredClone(entries.get(key)!.value) : null;
    if (operation === 'stateDelete') {
      total -= entries.get(key)?.bytes ?? 0; entries.delete(key); return true;
    }
    if (operation !== 'stateWrite') throw Error('未知组件状态操作');
    const check = (value: any, depth = 0): void => {
      if (depth > 16) throw Error('状态数据嵌套过深');
      if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
      if (typeof value === 'number' && Number.isFinite(value)) return;
      if (!value || typeof value !== 'object' || (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype)) throw Error('状态仅支持JSON数据');
      for (const child of Object.values(value)) check(child, depth + 1);
    };
    check(payload.value);
    const bytes = new TextEncoder().encode(JSON.stringify(payload.value)).length;
    const previous = entries.get(key)?.bytes ?? 0;
    const size = [...entries.values()].reduce((sum, item) => sum + item.bytes, 0) - previous + bytes;
    if (size > 1024 * 1024 || total - previous + bytes > 16 * 1024 * 1024 || (!entries.has(key) && entries.size >= 64)) throw Error('组件会话状态超出容量限制');
    entries.set(key, { value: structuredClone(payload.value), bytes });
    total += bytes - previous; scopes.set(scope, entries); return true;
  };
}
