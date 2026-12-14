import {withStickyTools} from './network/stickyWallDefinition.js';
import { withScreenViewSettings } from './network/screenViewDefinition.js';
import { withAIChatStyles } from './network/aiChatStyles.js';
import type { ComponentDefinition } from './components/model.js';
import type { Project } from './model.js';
import { assertProject } from './projectValidation.js';

/** Pure candidate migration; never changes the source object, file, or editor history. */
export function migrateProject(input: Project): { project: Project; migratedFrom?: number } {
  assertProject(input);
  const definitions = Object.entries(input.componentDefinitions ?? {}).map(
    ([id, d]) => [id, withStickyTools(withScreenViewSettings(withAIChatStyles(d as ComponentDefinition)))] as const,
  );
  if (input.schemaVersion >= 3)
    return {
      project: definitions.some(
        ([id, d]) =>
          d !==
          (input.componentDefinitions as Record<string, ComponentDefinition> | undefined)?.[id],
      )
        ? { ...input, componentDefinitions: Object.fromEntries(definitions) }
        : input,
    };
  const project = structuredClone(input);
  project.schemaVersion = 3;
  project.appVersion = '0.2.1-dev.1';
  if (input.schemaVersion === 1)
    for (const slide of project.slides)
      for (const element of slide.elements) {
        if (element.type === 'text') element.props.legacyTextLayout = true;
        if (element.type === 'image' && element.props.fit === undefined)
          element.props.fit = 'stretch';
      }
  assertProject(project);
  return { project, migratedFrom: input.schemaVersion };
}
