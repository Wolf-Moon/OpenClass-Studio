import type { ComponentDefinition } from '../components/model.js';

// Native editable definition; keep imported package identifiers independent for compatibility.
export function voteDefinition(): ComponentDefinition {
  return {
    componentSchemaVersion: '1.0.0',
    componentVersion: '1.0.0',
    componentKind: 'composite',
    componentId: 'org.openclass.network.vote',
    name: '联网投票与选择',
    description:
      '内置的原生声明式活动组件，教师自由编辑各部件外观。学生扫码作答，可按人或教师分配的小组统计。',
    tags: ['联网', '投票', '选择'],
    size: {
      width: 800,
      height: 480,
    },
    elements: [
      {
        id: 'title',
        type: 'text',
        x: 24,
        y: 20,
        width: 752,
        height: 64,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 0,
        props: {
          legacyTextLayout: false,
          text: '投票与选择',
          fill: 'transparent',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 32,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '投票与选择',
      },
      {
        id: 'results',
        type: 'text',
        x: 24,
        y: 100,
        width: 752,
        height: 170,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '请先开启联网课堂，再点击发布活动。',
          fill: '#eef4ff',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '请先开启联网课堂，再点击发布活动。',
      },
      {
        id: 'publish',
        type: 'text',
        x: 24,
        y: 300,
        width: 170,
        height: 56,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '发布活动',
          fill: '#dbeafe',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '发布活动',
      },
      {
        id: 'read',
        type: 'text',
        x: 214,
        y: 300,
        width: 170,
        height: 56,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 3,
        props: {
          legacyTextLayout: false,
          text: '刷新结果',
          fill: '#dbeafe',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '刷新结果',
      },
      {
        id: 'paused',
        type: 'text',
        x: 404,
        y: 300,
        width: 170,
        height: 56,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 4,
        props: {
          legacyTextLayout: false,
          text: '暂停提交',
          fill: '#dbeafe',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '暂停提交',
      },
      {
        id: 'open',
        type: 'text',
        x: 594,
        y: 300,
        width: 170,
        height: 56,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 5,
        props: {
          legacyTextLayout: false,
          text: '恢复提交',
          fill: '#dbeafe',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '恢复提交',
      },
      {
        id: 'closed',
        type: 'text',
        x: 24,
        y: 380,
        width: 170,
        height: 56,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 6,
        props: {
          legacyTextLayout: false,
          text: '结束活动',
          fill: '#dbeafe',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '结束活动',
      },
      {
        id: 'reveal',
        type: 'text',
        x: 214,
        y: 380,
        width: 170,
        height: 56,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 7,
        props: {
          legacyTextLayout: false,
          text: '公布结果',
          fill: '#dbeafe',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#172c48',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
        name: '公布结果',
      },
    ],
    parameters: [
      {
        key: 'activityId',
        label: '活动编号（不同题目请修改）',
        type: 'shortText',
        default: 'class-vote',
        maxLength: 80,
      },
      {
        key: 'question',
        label: '问题',
        type: 'shortText',
        default: '你更喜欢哪一种学习方式？',
        maxLength: 200,
      },
      {
        key: 'optionA',
        label: '选项A',
        type: 'shortText',
        default: '观察演示',
        maxLength: 200,
      },
      {
        key: 'optionB',
        label: '选项B',
        type: 'shortText',
        default: '小组讨论',
        maxLength: 200,
      },
      {
        key: 'optionC',
        label: '选项C',
        type: 'shortText',
        default: '动手制作',
        maxLength: 200,
      },
      {
        key: 'optionD',
        label: '选项D',
        type: 'shortText',
        default: '独立阅读',
        maxLength: 200,
      },
      {
        key: 'mode',
        label: '提交单位',
        type: 'enum',
        options: ['person', 'group'],
        default: 'person',
      },
      {
        key: 'allowReplace',
        label: '允许修改答案',
        type: 'boolean',
        default: true,
      },
    ],
    bindings: [
      {
        parameter: 'question',
        target: {
          elementId: 'title',
          path: 'props.text',
        },
      },
    ],
    states: [],
    requiredCapabilities: ['data.v1', 'network.activities.v1'],
    variables: [
      {
        name: 'payload',
        type: 'dictionary',
        initial: {},
      },
      {
        name: 'reply',
        type: 'dictionary',
        initial: {},
      },
      {
        name: 'option',
        type: 'dictionary',
        initial: {},
      },
      {
        name: 'field',
        type: 'dictionary',
        initial: {},
      },
      {
        name: 'event',
        type: 'dictionary',
        initial: {},
      },
      {
        name: 'options',
        type: 'list',
        initial: [],
      },
      {
        name: 'fields',
        type: 'list',
        initial: [],
      },
    ],
    dataBindings: [
      {
        elementId: 'results',
        path: 'props.text',
        value: {
          op: 'if',
          args: [
            {
              op: 'has',
              args: [
                {
                  variable: 'reply',
                },
                {
                  literal: 'value',
                },
              ],
            },
            {
              op: 'concat',
              args: [
                {
                  literal: '收到提交：',
                },
                {
                  op: 'get',
                  args: [
                    {
                      op: 'get',
                      args: [
                        {
                          variable: 'reply',
                        },
                        {
                          literal: 'value',
                        },
                      ],
                    },
                    {
                      literal: 'total',
                    },
                  ],
                },
                {
                  literal: '\n',
                },
                {
                  op: 'concat',
                  args: [
                    {
                      parameter: 'optionA',
                    },
                    {
                      literal: '：',
                    },
                    {
                      op: 'get',
                      args: [
                        {
                          op: 'get',
                          args: [
                            {
                              op: 'get',
                              args: [
                                {
                                  op: 'get',
                                  args: [
                                    {
                                      variable: 'reply',
                                    },
                                    {
                                      literal: 'value',
                                    },
                                  ],
                                },
                                {
                                  literal: 'counts',
                                },
                              ],
                            },
                            {
                              literal: 'answer',
                            },
                          ],
                        },
                        {
                          literal: 'A',
                        },
                      ],
                    },
                    {
                      literal: ' 票\n',
                    },
                  ],
                },
                {
                  op: 'concat',
                  args: [
                    {
                      parameter: 'optionB',
                    },
                    {
                      literal: '：',
                    },
                    {
                      op: 'get',
                      args: [
                        {
                          op: 'get',
                          args: [
                            {
                              op: 'get',
                              args: [
                                {
                                  op: 'get',
                                  args: [
                                    {
                                      variable: 'reply',
                                    },
                                    {
                                      literal: 'value',
                                    },
                                  ],
                                },
                                {
                                  literal: 'counts',
                                },
                              ],
                            },
                            {
                              literal: 'answer',
                            },
                          ],
                        },
                        {
                          literal: 'B',
                        },
                      ],
                    },
                    {
                      literal: ' 票\n',
                    },
                  ],
                },
                {
                  op: 'concat',
                  args: [
                    {
                      parameter: 'optionC',
                    },
                    {
                      literal: '：',
                    },
                    {
                      op: 'get',
                      args: [
                        {
                          op: 'get',
                          args: [
                            {
                              op: 'get',
                              args: [
                                {
                                  op: 'get',
                                  args: [
                                    {
                                      variable: 'reply',
                                    },
                                    {
                                      literal: 'value',
                                    },
                                  ],
                                },
                                {
                                  literal: 'counts',
                                },
                              ],
                            },
                            {
                              literal: 'answer',
                            },
                          ],
                        },
                        {
                          literal: 'C',
                        },
                      ],
                    },
                    {
                      literal: ' 票\n',
                    },
                  ],
                },
                {
                  op: 'concat',
                  args: [
                    {
                      parameter: 'optionD',
                    },
                    {
                      literal: '：',
                    },
                    {
                      op: 'get',
                      args: [
                        {
                          op: 'get',
                          args: [
                            {
                              op: 'get',
                              args: [
                                {
                                  op: 'get',
                                  args: [
                                    {
                                      variable: 'reply',
                                    },
                                    {
                                      literal: 'value',
                                    },
                                  ],
                                },
                                {
                                  literal: 'counts',
                                },
                              ],
                            },
                            {
                              literal: 'answer',
                            },
                          ],
                        },
                        {
                          literal: 'D',
                        },
                      ],
                    },
                    {
                      literal: ' 票\n',
                    },
                  ],
                },
              ],
            },
            {
              op: 'if',
              args: [
                {
                  op: 'has',
                  args: [
                    {
                      variable: 'reply',
                    },
                    {
                      literal: 'error',
                    },
                  ],
                },
                {
                  op: 'get',
                  args: [
                    {
                      variable: 'reply',
                    },
                    {
                      literal: 'error',
                    },
                  ],
                },
                {
                  literal: '请先开启联网课堂，再点击发布活动。',
                },
              ],
            },
          ],
        },
      },
    ],
    interactions: [
      {
        id: 'publish',
        source: {
          elementId: 'publish',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'options',
            operation: 'set',
            value: {
              literal: [],
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'set',
            value: {
              literal: {
                id: 'A',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'setKey',
            key: {
              literal: 'label',
            },
            value: {
              parameter: 'optionA',
            },
          },
          {
            type: 'updateData',
            variable: 'options',
            operation: 'push',
            value: {
              variable: 'option',
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'set',
            value: {
              literal: {
                id: 'B',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'setKey',
            key: {
              literal: 'label',
            },
            value: {
              parameter: 'optionB',
            },
          },
          {
            type: 'updateData',
            variable: 'options',
            operation: 'push',
            value: {
              variable: 'option',
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'set',
            value: {
              literal: {
                id: 'C',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'setKey',
            key: {
              literal: 'label',
            },
            value: {
              parameter: 'optionC',
            },
          },
          {
            type: 'updateData',
            variable: 'options',
            operation: 'push',
            value: {
              variable: 'option',
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'set',
            value: {
              literal: {
                id: 'D',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'option',
            operation: 'setKey',
            key: {
              literal: 'label',
            },
            value: {
              parameter: 'optionD',
            },
          },
          {
            type: 'updateData',
            variable: 'options',
            operation: 'push',
            value: {
              variable: 'option',
            },
          },
          {
            type: 'updateData',
            variable: 'field',
            operation: 'set',
            value: {
              literal: {
                id: 'answer',
                label: '请选择',
                type: 'choice',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'field',
            operation: 'setKey',
            key: {
              literal: 'options',
            },
            value: {
              variable: 'options',
            },
          },
          {
            type: 'updateData',
            variable: 'fields',
            operation: 'set',
            value: {
              literal: [],
            },
          },
          {
            type: 'updateData',
            variable: 'fields',
            operation: 'push',
            value: {
              variable: 'field',
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {},
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'title',
            },
            value: {
              parameter: 'question',
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'mode',
            },
            value: {
              parameter: 'mode',
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'allowReplace',
            },
            value: {
              parameter: 'allowReplace',
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'fields',
            },
            value: {
              variable: 'fields',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.publish',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'read',
        source: {
          elementId: 'read',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {},
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'paused',
        source: {
          elementId: 'paused',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {
                action: 'paused',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.control',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'open',
        source: {
          elementId: 'open',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {
                action: 'open',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.control',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'closed',
        source: {
          elementId: 'closed',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {
                action: 'closed',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.control',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'reveal',
        source: {
          elementId: 'reveal',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {
                action: 'reveal',
              },
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.control',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'on-started',
        source: {
          elementId: 'results',
          event: 'networkEvent',
          networkType: 'activity.started',
          eventVariable: 'event',
        },
        condition: {
          op: 'eq',
          args: [
            {
              op: 'get',
              args: [
                {
                  variable: 'event',
                },
                {
                  literal: 'activityId',
                },
              ],
            },
            {
              parameter: 'activityId',
            },
          ],
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {},
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'on-submitted',
        source: {
          elementId: 'results',
          event: 'networkEvent',
          networkType: 'activity.submitted',
          eventVariable: 'event',
        },
        condition: {
          op: 'eq',
          args: [
            {
              op: 'get',
              args: [
                {
                  variable: 'event',
                },
                {
                  literal: 'activityId',
                },
              ],
            },
            {
              parameter: 'activityId',
            },
          ],
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {},
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'on-changed',
        source: {
          elementId: 'results',
          event: 'networkEvent',
          networkType: 'activity.changed',
          eventVariable: 'event',
        },
        condition: {
          op: 'eq',
          args: [
            {
              op: 'get',
              args: [
                {
                  variable: 'event',
                },
                {
                  literal: 'activityId',
                },
              ],
            },
            {
              parameter: 'activityId',
            },
          ],
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {},
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'on-ended',
        source: {
          elementId: 'results',
          event: 'networkEvent',
          networkType: 'activity.ended',
          eventVariable: 'event',
        },
        condition: {
          op: 'eq',
          args: [
            {
              op: 'get',
              args: [
                {
                  variable: 'event',
                },
                {
                  literal: 'activityId',
                },
              ],
            },
            {
              parameter: 'activityId',
            },
          ],
        },
        actions: [
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'set',
            value: {
              literal: {},
            },
          },
          {
            type: 'updateData',
            variable: 'payload',
            operation: 'setKey',
            key: {
              literal: 'id',
            },
            value: {
              parameter: 'activityId',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'payload',
            },
            resultVariable: 'reply',
          },
        ],
      },
    ],
    ai: {
      version: 1,
      summary: '原生联网四选一投票；使用通用activity接口，无专用投票渲染器。',
      usage:
        '插入后设置activityId、question及optionA到optionD；mode=person或group。先配对课堂服务并开启课堂，再点击发布活动。group模式先在联网课堂管理面板分配成员。每个题目用不同activityId；相同编号再次发布不会清空已有提交。外观编辑器可编辑所有部件。使用activity事件后可追加hostVariableUpdate、playSequence、showMedia/showPage/navigateSlide动作。',
      examples: ['制作按人投票的问题，允许改票。', '制作按组提交的问题并设计每个按钮外观。'],
    },
  };
}
