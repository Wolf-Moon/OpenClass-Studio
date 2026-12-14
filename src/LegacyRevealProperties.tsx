import {NumberField} from './NumberField';
import type {CanvasElement} from './model';import type {Patch} from './store';
export function LegacyRevealProperties({items,patch}:{items:CanvasElement[];patch:(p:Patch[])=>void}){
 if(!items.some(e=>(e.reveal?.step??0)>0))return null;
 return (            <details><summary>旧版逐步呈现（兼容）</summary><section aria-label="逐步呈现"><p>此页保留旧版出现步骤。新效果请使用进入动画；修改这里不会重排现有动画。</p>
              <NumberField
                label="出现步骤（0为初始显示）"
                value={items[0]?.reveal?.step ?? 0}
                min={0}
                max={1000}
                mixed={items.some((e) => (e.reveal?.step ?? 0) !== (items[0]?.reveal?.step ?? 0))}
                onChange={(step) =>
                  patch(
                    items.map((e) => ({
                      id: e.id,
                      reveal: {
                        step: Math.round(step),
                        effect: e.reveal?.effect ?? 'appear',
                        duration: e.reveal?.duration ?? 300,
                      },
                    })),
                  )
                }
              />
              <label>
                出现效果
                <select
                  aria-label="出现效果"
                  value={items[0]?.reveal?.effect ?? 'appear'}
                  onChange={(ev) =>
                    patch(
                      items.map((e) => ({
                        id: e.id,
                        reveal: {
                          step: e.reveal?.step ?? 0,
                          effect: ev.target.value as 'appear' | 'fade',
                          duration: e.reveal?.duration ?? 300,
                        },
                      })),
                    )
                  }
                >
                  <option value="appear">立即出现</option>
                  <option value="fade">淡入</option>
                </select>
              </label>
              <NumberField
                label="出现时长 (ms)"
                value={items[0]?.reveal?.duration ?? 300}
                min={100}
                max={2000}
                onChange={(duration) =>
                  patch(
                    items.map((e) => ({
                      id: e.id,
                      reveal: {
                        step: e.reveal?.step ?? 0,
                        effect: e.reveal?.effect ?? 'appear',
                        duration,
                      },
                    })),
                  )
                }
              />
              <p className="hint">
                相同步骤一起出现；背景单击、空格或右方向键逐步推进。进入页面重新开始。
              </p>
            </section></details>
);
}
