---
name: openclass-studio
description: Author OpenClass Studio lessons, native or local HTML components, classroom activities, animation and shape packages without changing the host; or edit an open lesson through its authorized MCP bridge. Use the matching offline format or live inspected schema. Not generic HTML or PPTX editing.
metadata:
  version: 1.19.0
  api-version: 1.15.0
---

# OpenClass Studio

For lessons with rotatable 3D models, named viewpoints, FBX textures or part-driven slide actions, use the built-in model viewer and the [3D authoring guide and runnable examples](references/model3d.md).

For per-update teacher, group, review-team or class delivery and student AI notifications, see [scoped updates](references/scoped-updates.md) and the accompanying importable example.

For student group AI activities, use the [student task protocol and working example](references/student-ai.md).

Teacher-side local HTML components can declare network.aiAsk.v1 and call OpenClass.request("ai.ask", payload). See [HTML authoring](references/html-authoring.md) for the request and response contract.

For creating a complete lesson without an editor connection, author a self-contained Project JSON and let the teacher use 文件 → 导入完整课件 JSON. Read [complete JSON import](references/project-json.md) and its runnable samples. This needs no contextId/revision; include real embedded resources and component definitions, not invented base64. This is a separate offline authoring route, not a new MCP tool. Use the connected workflow below for editing an open project.

This updates the existing openclass-studio Skill against classroom-flow on 2026-11-17. The bridge, not this Skill, grants access. The teacher opens AI辅助 → AI 辅助编辑 → 外部 Agent 连接 and enables the intended scope. Use the generated stdio MCP configuration; never treat its private loopback HTTP URL as a Streamable HTTP endpoint. Do not put temporary tokens or provider keys in documents, projects or logs.

## Choose an authoring route

For new reusable components, animation/shape packages or classroom activities, start with [创作工具箱](references/authoring.md). Read only the applicable guide: [native components](references/component-authoring.md), [HTML bridge](references/html-authoring.md), [network teacher/student activities](references/network-authoring.md), [animations and shapes](references/animation-authoring.md), or [host orchestration](references/host-orchestration.md). [Runnable examples](references/authoring-examples.md) include validated JSON, occomp, projects and HTML; linked protocol snapshots reflect the actual assistant prompts. New component authoring is not limited to the existing library. Install through the existing assistant/library UI or embed definitions in full Project JSON, not an invented MCP installation command.

Native declarative components are preferred when they meet the request. HTML can implement genuinely unsupported internal interactions with declared parameters and existing bridge capabilities; it does not grant arbitrary host or student network access. Teacher HTML, student activity HTML and external URLs have different permissions. Do not change host source to satisfy an authoring request unless separately asked. Distinguish sample validation, real export playback, test-adapter network checks and classroom-device validation.

## Connected editing start

Read [Agent 操作手册](references/agent.md) for the six tools, connection, permissions, errors and output. Call openclass_capabilities and openclass_inspect before proposing edits. Live schemas and visible IDs take priority over the bundled snapshot. [完整命令](references/commands.md), [JSON合同](references/tool-contract.json) and [组件目录](references/components.md) supply details; load only the needed sections.

Plans have expectedRevision and 1–50 operations. Build with actual IDs. New objects declare ref, then use $ref later in that same plan; aliases do not persist across plans. New slides have no ref: execute slide.add, inspect again, then fill the new page. The teacher creates the initial blank project through the File menu; no project.create MCP tool exists.

## Execute and verify

Preview first with openclass_preview. Explain the returned changes and wait for approval in the editor; there is no Agent approve tool. Delete operations need delete permission and the extra confirmation. The online model's optional auto-execute switch does not grant external Agents approval privileges.

Apply the returned planId with a unique requestId. Reuse requestId only to retry that same plan. requires_confirmation means wait; stale_revision means re-inspect and rebuild, not just replace the revision number. Changing scope, selection or project can invalidate the plan. A committed plan is one undo unit.

Re-inspect to verify actual fields. When requested, openclass_output accepts kind save or html, requires whole-project/export permission, and asks the teacher to confirm the file destination. It takes no path. Check cancellation and errors. Saving data is not proof that visual playback, codecs or classroom networking work.

## Authoring decisions

Use element.add for text/basic shapes, asset.assign for authorized image/audio/video insertion, and component.add/update for declared components/parameters. Required resource bindings are exact target constraints; reference-only/excluded cannot be embedded. Missing resources require teacher import/binding; a path is not an assetId. inspect exposes metadata, not image pixels or audio content.

When editing through the connected MCP workflow, only components returned by inspect may be referenced. An external component may need the teacher to import and place it first. Preserve nested widget/tour fields when changing one field; do not assume deep merge. Authoring a new component definition belongs to the component assistant workflow, not an invented plan command.

Use text.style for exact local text, with occurrence when ambiguous; it only supports fields in its live schema. GUI-only paragraph controls are not automatically available here. Use animation.set/update/delete for ordinary animations and eventBindings/host.sequences for event-driven sequences; preserve unrelated tracks and bindings. host.variables exists for global/page variables; component-local data.v1 is a different scope. For panorama.* read the current schema and scene data; request coordinates only when required to target a specific unseen object, not when the teacher explicitly allows free placement.

## Examples and validation

Read [案例集](references/examples.md). Its plans.mjs builds five plans from freshly inspected context; it never connects, applies or approves. Do not replay recorded plan IDs against a different project. Test harness approval is not a production workflow. [核查报告](references/validation.md) separates deterministic engine/MCP tests from real model, client and classroom validation. For teacher-facing steps use [AI使用指南](references/teacher.md).


## Separate media delivery for full JSON import

For offline full-project JSON, optionally include top-level assetFiles mapping each asset ID to its expected filename or relative path (string). Leave missing resources out of assets. The teacher can choose individual files or a folder, review exact-name matches, validate, then generate. Duplicate filenames require manual resolution. Do not fabricate base64, local file access, or pretend assets are embedded. See references/project-json.md and references/examples/完整课件-待补齐素材.json. This import-only mechanism does not change live API resource binding rules.
