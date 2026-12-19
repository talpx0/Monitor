import { cn } from "@/lib/utils"
import { useId } from "react"

/**
 * Chronicle's mark: a tile in the theme's primary colour holding an open "C"
 * that closes on a dot, a timeline that ends today. Drawn with the primary
 * tokens, so it follows the customizer. config/brand.ts says which mark the
 * app uses; swap it there.
 */
export function ChronicleMark({ className }: { className?: string }) {
  const gradientId = useId().replace(/:/g, "")

  return (
    <svg viewBox="0 0 128 128" aria-hidden className={cn("size-4 shrink-0", className)}>
      <defs>
        <linearGradient id={`${gradientId}-x-back`} x1="0" y1="1" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop stopColor="#08d9f5" />
          <stop offset=".48" stopColor="#0878f6" />
          <stop offset="1" stopColor="#05e6f5" />
        </linearGradient>
        <linearGradient id={`${gradientId}-x-front`} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#0861df" />
          <stop offset=".5" stopColor="#00d9f4" />
          <stop offset="1" stopColor="#0964ea" />
        </linearGradient>
      </defs>
      <g transform="translate(13 33) scale(.115)">
        <path d="M80 0H535L608 106H338L292 373L166 516L235 106H0Z" className="fill-[#08090b] dark:fill-[#e8edf4]" />
        <path d="M249 500L716 0H882L407 500Z" fill={`url(#${gradientId}-x-back)`} />
        <path d="M370 132H506L812 496H660Z" fill={`url(#${gradientId}-x-front)`} />
      </g>
    </svg>
  )
}
