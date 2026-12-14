import { builtInComponents } from '../components/builtins';
import { definitionKey, type ComponentDefinition } from '../components/model';
import { validateDefinition } from '../components/validation';
import { componentAuthoringContract } from '../components/authoringContract';
import { componentEditorProtocol } from '../components/editorSchema';
import { dataExampleDefinition } from '../components/dataExample';
import { networkComponentProtocol } from '../network/transportProtocol';

export function isNetworkConversionComponent(d: ComponentDefinition) {
  return !!d.requiredCapabilities?.some(c => c.startsWith('network.') || c === 'actions.networkRequest');
}

// Local, synchronous definitions only. Web/Scratch need separate resource materialization.
let entries: ReturnType<typeof builtInComponents> | undefined;
export function conversionComponents() {
  return entries ??= builtInComponents().filter(e =>
    !/\.(web|scratch)$/.test(e.definition.componentId));
}
export function conversionDefinition(id: string, custom: ComponentDefinition[] = []) {
  const d = custom.find(d => definitionKey(d) === id) ??
    conversionComponents().find(e => definitionKey(e.definition) === id)?.definition;
  if (!d) throw Error(`转换组件不存在：${id}；必须引用组件目录或componentDefinitions中的完整定义`);
  return d;
}
export function validateConversionDefinitions(custom: ComponentDefinition[] = []) {
  if (!Array.isArray(custom) || custom.length > 40) throw Error('转换自定义组件最多40项');
  const ids = new Set<string>();
  for (const d of custom) {
    validateDefinition(d);
    if (!d.componentId.startsWith('user.')) throw Error('转换自定义组件须使用user.命名空间');
    if (d.definitions && Object.keys(d.definitions).length) throw Error('转换组件暂不支持嵌套定义，请拆为独立实例');
    const key = definitionKey(d);
    if (ids.has(key)) throw Error(`转换组件定义重复：${key}`);
    ids.add(key);
  }
}
export function conversionComponentPrompt() {
  return `组件化转换：先按功能选择，不要把全部交互摊成静态图形。标题、正文和装饰保持普通对象；倒计时、热点、任务列表和独立测验优先使用组件。已有组件能准确承接时引用目录；否则可定义原生声明式组件。不要仅因需要随机题库或计时器退回HTML。不得把原网页整页伪装成组件，来源具有多人提交、讨论、投票、作品展示等需求，或用户明确要求联网化时，可使用合适的联网组件；普通单机测验不能仅因存在答题按钮就自动改为联网任务。联网不是完全离线功能，必须在features.note及notes说明需要课堂服务器、教师开启活动和学生连接；涉及摄像头/麦克风说明HTTPS与授权。不得声称复制一个联网组件就已验证学生端完整流程。
方案顶层可选componentDefinitions:[完整ComponentDefinition]，自定义id必须user.开头。objects支持{ id:"quiz",type:"component",x:100,y:100,width:640,height:440,props:{},component:{definitionId:"user.quiz@1.0.0",overrides:{}} }。组件引用格式为componentId@componentVersion。内置只引用、不重写定义；实例的overrides键必须是该定义的参数key。自定义定义同一ID/版本跨页必须完全一致，否则换ID；不可同名覆盖。相同定义不同实例变量独立。组件参数、内部外观随工程保存可编辑；参数必须暴露题库、题干、答案、时长等教师需要修改的内容，不能把这些仅写死在事件中。
features.objectIds引用实例id；组件内部交互steps增加partId指定内部部件id，objectId仍为实例id；action使用实际组件动作名（如updateData/timerStart），variable为组件局部变量名，trigger仍click。宿主仅核验结构，不可自报实测通过。跨对象显隐等仍可在组件实例外层使用eventBindings，组件内部与外层事件协议不能混用。
内置组件目录（参数default不是用户原内容，必须按来源覆盖，缺少素材不能用示例图冒充）：${JSON.stringify(conversionComponents().map(({definition:d})=>({definitionId:definitionKey(d),name:d.name,description:d.description,parameters:d.parameters,capabilities:d.requiredCapabilities,requiresClassroomServer:isNetworkConversionComponent(d),parts:d.elements.map(e=>({id:e.id,type:e.type,name:e.name})),interactions:d.interactions.map(i=>({source:i.source,actions:i.actions.map(a=>({type:a.type,...('operation' in a?{operation:a.operation}:{}),...('variable' in a?{variable:a.variable}:{})}))})),ai:d.ai})))}
自定义组件完整结构示例：${JSON.stringify(dataExampleDefinition())}
自定义数据表达式{literal:值}/{parameter:参数key}/{variable:实例变量名}/{hostVariable:"global.变量名",fallback:0}/{op:运算名,args:[表达式]}，支持add/sub/mul/div/mod/min/max/eq/ne/lt/lte/gt/gte/and/or/not/if/length/get/has/concat/join/randomInt。实例变量variables:[{name,type:number/string/boolean/list/dictionary,initial,parameter?:初始化参数名}]，声明data.v1。交互condition布尔表达式，updateData按数组顺序执行，操作set/increment/push/pop/clear/insert/remove/setKey/deleteKey。显示通过dataBindings，不能只在features说明中声称实现。
${componentAuthoringContract()}
${componentEditorProtocol}
联网组件开发协议（仅在适合联网转换时使用；不得猜测接口）：${networkComponentProtocol}
联网实例必须使用稳定活动标识；不同任务使用不同标识，只有确需共享数据的同一活动才复用。不要写入学生身份、历史提交、服务器密钥或API Key。allowSaveData默认false，保留教师在宿主设置权限。联网能力仍受原有宿主校验和服务端权限控制。
本节仅扩展转换协议，最终仍只输出version:2转换方案，不输出独立组件包外壳definition/assets。素材引用仍仅允许当前转换assets中的ID；不生成base64、src、任意执行脚本。无法表达的局部使用htmlRegions并说明差异。
`;
}
