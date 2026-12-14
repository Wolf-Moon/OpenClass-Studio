import { animationKernel } from './animationCore';
export function delaySequence(source: string, count: number): number[] {
  if (!Number.isInteger(count) || count < 1 || count > 10000) throw Error('请先选择动画');
  const expression = source.replace(/\bn\b/g, String(count)).replace(/\bi\b/g, 't');
  const core = animationKernel(),
    tree = core.parse(expression);
  return Array.from({ length: count }, (_, index) => {
    const ms = Math.round(core.evaluate(tree, index + 1) * 1000);
    if (ms < 0 || ms > 60000) throw Error('每个延时须在0～60秒之间');
    return ms;
  });
}
