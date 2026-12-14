export const htmlAuthoringExample = {
  name: '可配置答案卡',
  parameters: [{ key: 'answer', label: '答案', type: 'longText', default: '教师可修改这段文字' }],
  editor: { version: 1, title: '答案卡设置', tabs: [{ id: 'content', label: '内容', groups: [{ label: '答案', fields: [{ key: 'answer', label: '答案', kind: 'textarea' }] }] }] },
  html: '<!doctype html><meta charset="utf-8"><button id="reveal">揭晓</button><p id="answer" hidden></p><script>(async()=>{const api=OpenClass;const context=await api.request("context");const answer=document.getElementById("answer");answer.textContent=context.parameters.answer;answer.hidden=(await api.request("stateRead",{key:"revealed"}))!==true;document.getElementById("reveal").onclick=async()=>{await api.request("stateWrite",{key:"revealed",value:true});answer.hidden=false;};})().catch(e=>{document.body.append(document.createTextNode(e.message));});</script>',
  assetReferences: [],
  ai: { version: 1, summary: '教师配置答案，点击揭晓并保留本次放映状态。', usage: '设置answer参数。stateRead/stateWrite按实例隔离；换页返回保留，刷新重新开始。', examples: ['修改答案文字'] },
};
export const htmlAuthoringProtocol = `
本地HTML也可以有宿主参数设置面板。交付一个json代码块，使用{name,html,parameters,editor,assetReferences,ai}，不要要求教师手工建立definition.json、manifest.json或ZIP，组件制作助手负责校验打包安装。parameters与声明式组件同格式，editor复用宿主配置面板规范；HTML必须通过await OpenClass.request("context")读取parameters并应用。声明参数不等于已应用，不得忽略参数写死常量。教师编辑时在宿主设置，学生放映时需要的输入框由HTML编写。HTML简写的widget参数名保留，不能重复声明。
新增本地HTML实例会话接口：stateRead {key}返回原始JSON值或null；stateWrite {key,value}中value为原始JSON，不是表达式；stateDelete {key}；stateClear {}仅清空自己的实例。宿主按页面/内部对象隔离，不允许自选其他实例；翻页返回保持，刷新/重新开始放映清空，不入工程，不跨设备。每实例最多64键/1MiB，播放器总16MiB，深度16。刮痕使用归一化点数组，笔画结束保存，尺寸变化重绘；不依赖沙箱localStorage，也不需要预建全局变量。该接口限教师本地HTML桥，外部网址与学生活动HTML不可据此假设同样权限。context提供instanceId，但无需手工拼接存储键。
学生课堂页的自定义 HTML 和网页投射沙箱可在自身 document 使用 window.OpenClassPopups.showModal(dialog)，公共入口自动标记并显示教学弹窗。自管浮层每次显示后调用 window.OpenClassPopups.register(element)，关闭时隐藏或移除。含凭据、设备授权等私人区域设置 data-no-share。普通活动内部弹窗随活动画面采集。旧版或独立网页可用原生 dialog.showModal() 回退。此接口限当前文档，不是 OpenClass.request 操作，不访问 parent.document。
以下完整示例可直接交给组件制作助手，不需要用户手工打包：
${JSON.stringify(htmlAuthoringExample)}
`;
