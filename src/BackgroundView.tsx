import type { Project, Slide } from './model';
export function BackgroundView({ project, slide }: { project: Project; slide: Slide }) {
  return slide.backgroundImage ? (
    <img
      className="page-background"
      src={project.assets[slide.backgroundImage.assetId]}
      alt=""
      style={{ objectFit: slide.backgroundImage.fit }}
    />
  ) : null;
}
