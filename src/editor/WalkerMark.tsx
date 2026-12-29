import { useStore, type View } from '../store'
import { useWalker } from '../walker'
import { toScreen } from './Dimensions'

/** Chỗ đang đứng và hướng nhìn khi đi dạo, hiện trên mặt bằng. */
export function WalkerMark({ view }: { view: View }) {
  const walking = useStore((s) => s.walking)
  return walking ? <Mark view={view} /> : null
}

function Mark({ view }: { view: View }) {
  const { x, y, yaw } = useWalker()
  const at = toScreen({ x, y }, view)
  return (
    <g className="walker" transform={`translate(${at.x} ${at.y}) rotate(${(yaw * 180) / Math.PI})`}>
      <path d="M0 0L-26 -44A52 52 0 0 1 26 -44Z" />
      <circle r={7} />
    </g>
  )
}
