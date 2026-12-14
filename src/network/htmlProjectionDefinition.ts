import { withProjectionParts } from './projectionAppearance.js';
import { chatDefinition } from './chatDefinition.js';
import { defaultWidget } from '../teaching/widgets.js';
export function htmlProjectionDefinition() {
  const d = chatDefinition();
  d.componentId = 'org.openclass.network.html-projection';
  d.name = '网页投射';
  d.description = '将本地互动网页投射给学生，支持内嵌视频。配合新版课堂服务器，学生可查看接收进度，连接中断后可重试。翻页自动结束。';
  d.tags = ['联网', '网页', '投射'];
  d.requiredCapabilities = [
    'teaching.v1',
    'network.htmlProjection.v1',
    'network.activities.v1',
    'network.files.v1',
  ];
  d.elements = d.elements.filter((e) =>
    ['title', 'connection', 'connect', 'messages'].includes(e.id),
  );
  d.elements.find((e) => e.id === 'title')!.props.text = '网页投射';
  d.elements.find((e) => e.id === 'messages')!.props.text = '放映时由教师开始投射';
  d.parameters = [
    {
      key: 'activityId',
      label: '活动编号',
      type: 'shortText',
      default: 'web-projection',
      maxLength: 80,
    },
    { key: 'title', label: '活动名称', type: 'shortText', default: '网页活动', maxLength: 120 },
    { key: 'widget', label: '本地网页', type: 'teachingWidget', default: defaultWidget('web') },
  ];
  d.bindings = [{ parameter: 'title', target: { elementId: 'title', path: 'props.text' } }];
  d.interactions = [];
  d.states = [];
  d.collection = false;
  d.ai = {
    version: 1,
    summary: d.description,
    usage:
      '绑定widget.assetId为工程内text/html素材，widget.kind必须web。widget.popup使用标准PopupOptions，borderless:true可隐藏标题栏且点击外部关闭。学生可以滚动长页或自行重新连接投射（重置该学生网页未保存操作）。教师点击开始投射后学生弹窗开启，翻页或结束投射销毁学生网页；返回页面不自动重开。网页需自包含资源，不支持外部网站代理或任意父页面权限。',
    examples: ['把本地互动网页发给当前页学生，教师手动开始和结束'],
  };
  return withProjectionParts(d);
}
