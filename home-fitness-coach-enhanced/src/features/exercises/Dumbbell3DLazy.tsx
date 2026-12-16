import Dumbbell3D from "./Dumbbell3D";

export interface Dumbbell3DLazyProps {
  size?: number;
  accent?: string;
  className?: string;
}

/**
 * Wrapper around the lightweight animated dumbbell visual.
 */
export default function Dumbbell3DLazy({
  size = 96,
  accent = "#2D8A68",
  className = "",
}: Dumbbell3DLazyProps) {
  return <Dumbbell3D size={size} accent={accent} className={className} />;
}
