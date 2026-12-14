import type { ComponentDefinition } from '../components/model.js';

// Native editable definition; keep imported package identifiers independent for compatibility.
export function multiVoteDefinition(): ComponentDefinition {
  return {
    componentSchemaVersion: '1.0.0',
    componentId: 'org.openclass.network.multi-vote',
    componentVersion: '1.0.1',
    componentKind: 'composite',
    name: '多题投票（可视化配置）',
    description:
      '教师发布多题投票活动，学生通过课堂扫码表单提交，教师可开放、暂停、结束、揭晓、重启、读取和导出结果。',
    tags: ['联网', '投票', '多题', '课堂活动'],
    size: {
      width: 720,
      height: 840,
    },
    elements: [
      {
        id: 'background',
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 720,
        height: 840,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 0,
        props: {
          text: '',
          fill: '#eef4ff',
          stroke: '#315fcb',
          strokeWidth: 2,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 16,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'title',
        type: 'text',
        x: 24,
        y: 20,
        width: 672,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '课堂多题投票',
          fill: '#eef4ff',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 28,
          bold: true,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'subtitle',
        type: 'text',
        x: 24,
        y: 72,
        width: 672,
        height: 36,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '点击“编辑投票题目”配置内容；开启联网课堂后发布。',
          fill: '#eef4ff',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#315fcb',
          fontFamily: 'Arial',
          fontSize: 16,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'idText',
        type: 'text',
        x: 24,
        y: 112,
        width: 672,
        height: 36,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '活动ID：class-vote-1',
          fill: '#eef4ff',
          stroke: '#315fcb',
          strokeWidth: 0,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 16,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'preview',
        type: 'text',
        x: 24,
        y: 152,
        width: 672,
        height: 140,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '题目预览',
          fill: '#ffffff',
          stroke: '#b8cdf5',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 14,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'status',
        type: 'text',
        x: 24,
        y: 302,
        width: 672,
        height: 70,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '状态：未读取',
          fill: '#ffffff',
          stroke: '#b8cdf5',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'results',
        type: 'text',
        x: 24,
        y: 382,
        width: 672,
        height: 200,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '计数：暂无',
          fill: '#ffffff',
          stroke: '#b8cdf5',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 14,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'exportText',
        type: 'text',
        x: 24,
        y: 592,
        width: 672,
        height: 120,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 1,
        props: {
          legacyTextLayout: false,
          text: '导出：暂无',
          fill: '#ffffff',
          stroke: '#b8cdf5',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 12,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
        },
      },
      {
        id: 'btnPublish',
        type: 'text',
        x: 24,
        y: 724,
        width: 100,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '发布',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
      {
        id: 'btnRead',
        type: 'text',
        x: 134,
        y: 724,
        width: 100,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '读取',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
      {
        id: 'btnOpen',
        type: 'text',
        x: 244,
        y: 724,
        width: 100,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '开放',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
      {
        id: 'btnPause',
        type: 'text',
        x: 354,
        y: 724,
        width: 100,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '暂停',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
      {
        id: 'btnClose',
        type: 'text',
        x: 464,
        y: 724,
        width: 100,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '结束',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
      {
        id: 'btnReveal',
        type: 'text',
        x: 574,
        y: 724,
        width: 100,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '揭晓',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
      {
        id: 'btnRestart',
        type: 'text',
        x: 24,
        y: 784,
        width: 100,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '重启',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
      {
        id: 'btnExport',
        type: 'text',
        x: 134,
        y: 784,
        width: 120,
        height: 48,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 2,
        props: {
          legacyTextLayout: false,
          text: '读取明细',
          fill: '#dce8ff',
          stroke: '#315fcb',
          strokeWidth: 1,
          color: '#17233d',
          fontFamily: 'Arial',
          fontSize: 18,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
    ],
    parameters: [
      {
        key: 'activityId',
        label: '活动ID（ASCII字母数字下划线短横线点）',
        type: 'shortText',
        default: 'class-vote-1',
        maxLength: 80,
      },
      {
        key: 'activityTitle',
        label: '活动标题',
        type: 'shortText',
        default: '课堂多题投票',
        maxLength: 120,
      },
      {
        key: 'mode',
        label: '参与模式（person 或 group）',
        type: 'shortText',
        default: 'person',
        maxLength: 10,
      },
      {
        key: 'allowReplace',
        label: '允许修改答案',
        type: 'boolean',
        default: true,
      },
      {
        key: 'fields',
        label: '题目字段列表（JSON）',
        type: 'list',
        default: [
          {
            id: 'q1',
            label: '你最喜欢哪种活动？',
            type: 'choice',
            options: [
              {
                id: 'a',
                label: '小组讨论',
              },
              {
                id: 'b',
                label: '动手实验',
              },
              {
                id: 'c',
                label: '课堂游戏',
              },
            ],
          },
          {
            id: 'q2',
            label: '你对本节课的掌握程度？',
            type: 'choice',
            options: [
              {
                id: 'a',
                label: '很好',
              },
              {
                id: 'b',
                label: '一般',
              },
              {
                id: 'c',
                label: '需帮助',
              },
            ],
          },
        ],
      },
    ],
    bindings: [
      {
        parameter: 'activityTitle',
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
        name: 'publishPayload',
        type: 'dictionary',
        initial: {
          id: 'class-vote-1',
          title: '课堂多题投票',
          mode: 'person',
          allowReplace: true,
          fields: [],
        },
      },
      {
        name: 'readPayload',
        type: 'dictionary',
        initial: {
          id: 'class-vote-1',
        },
      },
      {
        name: 'controlPayload',
        type: 'dictionary',
        initial: {
          id: 'class-vote-1',
          action: 'open',
        },
      },
      {
        name: 'reply',
        type: 'dictionary',
        initial: {
          ok: false,
          error: '尚未读取',
        },
      },
      {
        name: 'exportReply',
        type: 'dictionary',
        initial: {
          ok: false,
          error: '尚未导出',
        },
      },
    ],
    dataBindings: [
      {
        elementId: 'idText',
        path: 'props.text',
        value: {
          op: 'concat',
          args: [
            {
              literal: '活动ID：',
            },
            {
              parameter: 'activityId',
            },
          ],
        },
      },
      {
        elementId: 'status',
        path: 'props.text',
        value: {
          op: 'if',
          args: [
            {
              op: 'get',
              args: [
                {
                  variable: 'reply',
                },
                {
                  literal: 'ok',
                },
              ],
            },
            {
              op: 'concat',
              args: [
                {
                  literal: '状态：',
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
                      literal: 'status',
                    },
                  ],
                },
                {
                  literal: '  参与：',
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
                  literal: '  已揭晓：',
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
                      literal: 'revealed',
                    },
                  ],
                },
              ],
            },
            {
              op: 'concat',
              args: [
                {
                  literal: '错误：',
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
              ],
            },
          ],
        },
      },
      {
        elementId: 'results',
        path: 'props.text',
        value: {
          op: 'if',
          args: [
            {
              op: 'get',
              args: [
                {
                  variable: 'reply',
                },
                {
                  literal: 'ok',
                },
              ],
            },
            {
              op: 'concat',
              args: [
                {
                  literal: '计数：',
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
                      literal: 'counts',
                    },
                  ],
                },
                {
                  literal: '\n共享：',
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
                      literal: 'shared',
                    },
                  ],
                },
              ],
            },
            {
              op: 'concat',
              args: [
                {
                  literal: '错误：',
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
              ],
            },
          ],
        },
      },
      {
        elementId: 'exportText',
        path: 'props.text',
        value: {
          op: 'if',
          args: [
            {
              op: 'get',
              args: [
                {
                  variable: 'exportReply',
                },
                {
                  literal: 'ok',
                },
              ],
            },
            {
              op: 'concat',
              args: [
                {
                  literal: '导出：',
                },
                {
                  op: 'get',
                  args: [
                    {
                      variable: 'exportReply',
                    },
                    {
                      literal: 'value',
                    },
                  ],
                },
              ],
            },
            {
              op: 'concat',
              args: [
                {
                  literal: '导出错误：',
                },
                {
                  op: 'get',
                  args: [
                    {
                      variable: 'exportReply',
                    },
                    {
                      literal: 'error',
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
      {
        elementId: 'preview',
        path: 'props.text',
        value: {
          op: 'concat',
          args: [
            {
              literal: '本活动共 ',
            },
            {
              op: 'length',
              args: [
                {
                  parameter: 'fields',
                },
              ],
            },
            {
              literal: ' 道题。请在“编辑投票题目”中增删、修改和排序。',
            },
          ],
        },
      },
    ],
    interactions: [
      {
        id: 'publishActivity',
        source: {
          elementId: 'btnPublish',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'publishPayload',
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
            variable: 'publishPayload',
            operation: 'setKey',
            key: {
              literal: 'title',
            },
            value: {
              parameter: 'activityTitle',
            },
          },
          {
            type: 'updateData',
            variable: 'publishPayload',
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
            variable: 'publishPayload',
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
            variable: 'publishPayload',
            operation: 'setKey',
            key: {
              literal: 'fields',
            },
            value: {
              parameter: 'fields',
            },
          },
          {
            type: 'networkRequest',
            operation: 'activity.publish',
            payload: {
              variable: 'publishPayload',
            },
            resultVariable: 'reply',
          },
          {
            type: 'updateData',
            variable: 'readPayload',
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
              variable: 'readPayload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'readActivity',
        source: {
          elementId: 'btnRead',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'readPayload',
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
              variable: 'readPayload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'openActivity',
        source: {
          elementId: 'btnOpen',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'controlPayload',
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
            variable: 'controlPayload',
            operation: 'setKey',
            key: {
              literal: 'action',
            },
            value: {
              literal: 'open',
            },
          },
          {
            type: 'updateData',
            variable: 'readPayload',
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
              variable: 'controlPayload',
            },
            resultVariable: 'reply',
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'readPayload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'pauseActivity',
        source: {
          elementId: 'btnPause',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'controlPayload',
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
            variable: 'controlPayload',
            operation: 'setKey',
            key: {
              literal: 'action',
            },
            value: {
              literal: 'paused',
            },
          },
          {
            type: 'updateData',
            variable: 'readPayload',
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
              variable: 'controlPayload',
            },
            resultVariable: 'reply',
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'readPayload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'closeActivity',
        source: {
          elementId: 'btnClose',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'controlPayload',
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
            variable: 'controlPayload',
            operation: 'setKey',
            key: {
              literal: 'action',
            },
            value: {
              literal: 'closed',
            },
          },
          {
            type: 'updateData',
            variable: 'readPayload',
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
              variable: 'controlPayload',
            },
            resultVariable: 'reply',
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'readPayload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'revealActivity',
        source: {
          elementId: 'btnReveal',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'controlPayload',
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
            variable: 'controlPayload',
            operation: 'setKey',
            key: {
              literal: 'action',
            },
            value: {
              literal: 'reveal',
            },
          },
          {
            type: 'updateData',
            variable: 'readPayload',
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
              variable: 'controlPayload',
            },
            resultVariable: 'reply',
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'readPayload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'restartActivity',
        source: {
          elementId: 'btnRestart',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'controlPayload',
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
            variable: 'controlPayload',
            operation: 'setKey',
            key: {
              literal: 'action',
            },
            value: {
              literal: 'restart',
            },
          },
          {
            type: 'updateData',
            variable: 'readPayload',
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
              variable: 'controlPayload',
            },
            resultVariable: 'reply',
          },
          {
            type: 'networkRequest',
            operation: 'activity.read',
            payload: {
              variable: 'readPayload',
            },
            resultVariable: 'reply',
          },
        ],
      },
      {
        id: 'exportActivity',
        source: {
          elementId: 'btnExport',
          event: 'click',
        },
        actions: [
          {
            type: 'updateData',
            variable: 'readPayload',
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
            operation: 'activity.export',
            payload: {
              variable: 'readPayload',
            },
            resultVariable: 'exportReply',
          },
        ],
      },
    ],
    ai: {
      version: 1,
      summary:
        '教师端联网多题投票控制组件，使用 network.activities.v1 发布一个包含多道 choice 题目的活动，并控制开放、暂停、结束、揭晓、重启、读取和导出。',
      usage:
        '点击编辑投票题目设置题干、选项和收集规则。所有动作共用一个活动编号。界面外观仍用外观编辑器调整。明细下载在联网课堂管理面板。',
      examples: [
        '在 fields 中增加第三道选择题，把 activityId 改为 class-vote-2，然后点击发布。',
        '发布后让学生扫码提交，点击读取查看 total 和 counts，点击揭晓向学生展示结果。',
        '小组投票时把 mode 参数改为 group，并先在课堂面板完成分组。',
        '点击导出结果获取包含 submissions 的 JSON 用于存档。',
      ],
    },
    editor: {
      version: 1,
      title: '编辑投票题目',
      tabs: [
        {
          id: 'questions',
          label: '题目',
          groups: [
            {
              label: '活动内容',
              fields: [
                {
                  key: 'activityTitle',
                  label: '活动标题',
                  kind: 'text',
                  required: true,
                  maxLength: 120,
                },
                {
                  key: 'fields',
                  label: '题目',
                  kind: 'list',
                  minItems: 1,
                  maxItems: 20,
                  itemLabel: 'label',
                  fields: [
                    {
                      key: 'id',
                      label: '内部编号',
                      kind: 'text',
                      autoId: true,
                    },
                    {
                      key: 'label',
                      label: '题干',
                      kind: 'text',
                      required: true,
                      maxLength: 200,
                    },
                    {
                      key: 'type',
                      label: '题型',
                      kind: 'select',
                      options: [
                        {
                          value: 'choice',
                          label: '单选题',
                        },
                        {
                          value: 'multiple',
                          label: '多选题',
                        },
                      ],
                    },
                    {
                      key: 'options',
                      label: '选项',
                      kind: 'list',
                      minItems: 2,
                      maxItems: 30,
                      itemLabel: 'label',
                      fields: [
                        {
                          key: 'id',
                          label: '内部编号',
                          kind: 'text',
                          autoId: true,
                        },
                        {
                          key: 'label',
                          label: '选项内容',
                          kind: 'text',
                          required: true,
                          maxLength: 200,
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: 'rules',
          label: '收集规则',
          groups: [
            {
              label: '提交方式',
              fields: [
                {
                  key: 'mode',
                  label: '答案按谁统计',
                  kind: 'select',
                  options: [
                    {
                      value: 'person',
                      label: '每位学生',
                    },
                    {
                      value: 'group',
                      label: '每个小组',
                    },
                  ],
                },
                {
                  key: 'allowReplace',
                  label: '允许修改答案',
                  kind: 'boolean',
                },
              ],
            },
            {
              label: '高级：活动标识',
              collapsed: true,
              fields: [
                {
                  key: 'activityId',
                  label: '活动编号',
                  kind: 'text',
                  required: true,
                  maxLength: 80,
                  help: '同编号共享本次课堂状态；新题目请使用新编号，所有操作自动共用此值。',
                },
              ],
            },
          ],
        },
      ],
    },
  };
}
