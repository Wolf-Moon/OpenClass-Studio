# 让组件逐次决定谁能看到更新

同一份学习单可以把草稿同步给本组，把疑问私发送给老师，再把选定的方案发给互评大组或全班。组件在每次发布更新时选择范围，可以按教学流程自动选择，也可以把选择交给使用者。[可导入样例](examples/authoring/scoped-updates.occomp) · [教师页面](examples/authoring/scoped-updates-teacher.html) · [学生页面](examples/authoring/scoped-updates-student.html)

## 接入前检查

教师 HTML 组件声明 `network.activities.v1`。学生进入教师通过 `activity.setView` 发布的活动 HTML，读取 `context.parameters.activityId`。双方均使用 `OpenClass.request('network',{operation,payload})`。从 `activity.read {id}` 取得 `runId` 和 `componentUpdatesVersion`。值为 1 时支持本协议。旧学生接口也有一个名叫 `on` 的空函数，仅判断它是否存在会误判。学生页随课堂服务器提供，教师课件需要使用认识新操作的宿主导出。

| scope | 谁能收到通知和读取作品 | 收件目标 |
|---|---|---|
| teacher | 教师端。学生发送者通过请求返回值知道发送成功 | 无需 target |
| group | 当前小组成员 | 学生由服务器确定。教师发送时传真实 groupId 作为 target |
| team | 同一活动本轮互评大组的成员 | 学生由服务器确定。教师发送时传大组 id 作为 target |
| class | 教师及有权进入该活动的学生 | 无需 target |

## 发送和读取

```js
const {parameters} = await OpenClass.request('context');
const id = parameters.activityId;
const net = (operation,p={}) => OpenClass.request('network',{operation,payload:{...p,id}});
const activity = await net('activity.read');
if (activity.componentUpdatesVersion !== 1) throw Error('请升级课堂服务器');
const runId = activity.runId;
await net('activity.updatePublish',{runId,key:'plan',scope:'group',value:{text:'本组的方案'}});
const {updates} = await net('activity.updatesRead',{runId});
```

- 返回的每条记录含 `scope,target?,sender,key,value,revision`。同发送者、范围、目标和 key 对应一条记录。各成员分别撰写时各自保留一条。需要避免旧编辑覆盖新编辑时，发送时附 `ifRevision`，新记录填 0，已有记录填上次版本。冲突后重读。
- 改范围会向新受众另发一份。已经公开的内容仍然公开。仅私发教师时不要另外写入全班可读的 `activity.sharedUpdate`。
- 每条内容最多 16 KiB，每轮每活动最多 512 条、合计 1 MiB。用简短文字或结构化数据。大文件走原素材接口，发送引用本身不会改变原文件的访问权限。
- 暂停或结束活动后仍可读当前轮，暂停写入。重开活动会清空本轮作品和大组配置。针对课后留存的正式作业，仍走 `activity.submit` 和既有收集流程。

## 教师建立互评大组

用 `group.list` 取得课堂实际 `groupId`。教师调用下面的操作，整体设置当前活动本轮的分组，可以设置多个互评大组，同一小组最多参加其中一个。学生端不能自行指定别组为收件人。

```js
await net('activity.setTeams',{runId,teams:[
  {id:'review-a',groups:[group1,group2]},
  {id:'review-b',groups:[group3,group4]}
]});
```

调整成员后按当前归属重新读取。新成员可看到其当前组本轮已有作品，离组者之后不能再读取原组作品。此前已显示或保存到设备的内容无法远程收回。

## 接收通知与恢复

先 `OpenClass.on(handler)`，再读初始快照。回调返回的异步请求应自行处理错误。注册返回取消订阅函数，视图销毁时可调用。学生页面为各活动共用一条等待连接。按当前活动编号过滤，AI 任务还需核对轮次和任务编号。

| 收到的 event.type | 组件动作 |
|---|---|
| activity.contentUpdated | 收到 scope、key、revision 后，读取本轮 updatesRead。通知里没有作品正文 |
| activity.audienceChanged | 重新读取并替换可见列表，清除已失去权限的旧显示 |
| activity.changed、activity.started、activity.ended | 重新读取 activity.read，更新 status、runId 和教师写入的 shared.phase 等环节数据 |
| activity.aiChanged | 核对 runId、requestId。running 可更新进度，succeeded 或 failed 时调用 activity.aiRead 取本组结果或错误 |
| events.reset | 初始化、订阅集合改变或错过历史事件时重读活动和可见作品。运行中的 AI 任务用 aiList/aiRead 恢复 |

用最新快照更新收件列表，保留学生当前输入框和未发送草稿。短时间重叠的读请求只应用最新结果。老师重开活动时重新使用服务器返回的轮次。旧服务器支持的环节和 AI 查询可以低频回退；遇到不支持分范围更新的服务器时提示升级，以免私密作品被意外公开。

## 试用样例

导入组件并放入一页课件，连接课堂后点击“发布活动”。让学生加入，给两台设备分配同一小组，再让第三台加入另一组。同步本组草稿时，前两台能看到文字；送给老师时，教师收件区出现内容。点击教师端“将当前小组合为一个互评大组”后再发给大组，第三台也能看到。其他组件可以按自己的规则建立多个互评大组。点击“公开展示”则让所有能进入活动的组和教师看到该条内容。
