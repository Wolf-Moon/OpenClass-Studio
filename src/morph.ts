import type { Project, Slide } from './model.js';

export function previousVisibleSlide(project: Project, slideId: string) {
  const slides = project.slides;
  for (let i = slides.findIndex(s => s.id === slideId) - 1; i >= 0; i--)
    if (!slides[i].hidden) return slides[i];
}

export function uniqueMorphObjects(slide?: Slide) {
  const items = new Map<string, Slide['elements'][number] | null>();
  for (const e of slide?.elements ?? []) {
    const id = e.morphId ?? e.id;
    items.set(id, items.has(id) ? null : e);
  }
  return items;
}
