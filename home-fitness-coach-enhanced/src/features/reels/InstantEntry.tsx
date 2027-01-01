import { lazy, Suspense, type ComponentProps } from "react";

const Composer = lazy(() => import("./InstantModals").then(m => ({default:m.InstantComposerModal})));
const Viewer = lazy(() => import("./InstantModals").then(m => ({default:m.InstantViewerModal})));

function Opening() {
  return <div role="status" className="fixed inset-x-0 bottom-24 z-[100] mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm text-void">Opening…</div>;
}

export function InstantComposerModal(props:ComponentProps<typeof Composer>) {
  if (!props.open) return null;
  return <Suspense fallback={<Opening/>}><Composer {...props}/></Suspense>;
}

export function InstantViewerModal(props:ComponentProps<typeof Viewer>) {
  if (!props.instant && !props.frames?.length) return null;
  return <Suspense fallback={<Opening/>}><Viewer {...props}/></Suspense>;
}
