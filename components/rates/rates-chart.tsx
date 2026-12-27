"use client"

import { useEffect, useRef, useState } from "react"
import * as echarts from "echarts"
import { resolveCssColor, watchTheme } from "@/kit/shader/colour"
import { getDateTimeFormatter } from "@/lib/intl-formatters"

export function RatesChart({ option, className = "h-80" }: { option: echarts.EChartsOption; className?: string }) {
  const root = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  const labelTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [zoomLabel, setZoomLabel] = useState<string | null>(null)
  useEffect(() => {
    if (!root.current) return
    chart.current = echarts.init(root.current)
    const resize = () => chart.current?.resize()
    const observer = new ResizeObserver(resize)
    observer.observe(root.current)
    const frame = requestAnimationFrame(resize)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      chart.current?.dispose()
      chart.current = null
    }
  }, [])
  useEffect(() => {
    const frame = requestAnimationFrame(() => chart.current?.resize())
    return () => cancelAnimationFrame(frame)
  }, [className])
  useEffect(() => {
    const applyOption = () => {
      const host = document.documentElement
      const theme = getComputedStyle(host)
      const color = (name: string, fallback: string, alpha = 1) => {
        const token = theme.getPropertyValue(name).trim() || fallback
        const [red, green, blue] = resolveCssColor(host, token).map((channel) =>
          Math.round(channel * 255)
        )
        return `rgba(${red}, ${green}, ${blue}, ${alpha})`
      }
      const primary = color("--primary", "#6750a4")
      const muted = color("--muted", "#eeeeee")
      const border = color("--border", "#d4d4d8")
      const foreground = color("--muted-foreground", "#71717a")
      const dataZoom = Array.isArray(option.dataZoom)
        ? option.dataZoom.map((zoom) =>
            zoom.type === "slider"
              ? {
                  ...zoom,
                  backgroundColor: color("--muted", "#eeeeee", 0.35),
                  borderColor: border,
                  fillerColor: color("--primary", "#6750a4", 0.3),
                  handleStyle: { color: primary, borderColor: primary },
                  moveHandleStyle: { color: primary, borderColor: primary },
                  dataBackground: {
                    lineStyle: { color: foreground, opacity: 0.5 },
                    areaStyle: { color: muted, opacity: 0.35 },
                  },
                  selectedDataBackground: {
                    lineStyle: { color: primary, opacity: 0.8 },
                    areaStyle: { color: primary, opacity: 0.18 },
                  },
                }
              : zoom
          )
        : option.dataZoom

      chart.current?.setOption({ ...option, dataZoom }, true)
    }

    applyOption()
    const showZoomLabel = () => {
      const series = Array.isArray(option.series)
        ? option.series
        : option.series
          ? [option.series]
          : []
      const dates = series.flatMap((item) => {
        if (!item || !("data" in item) || !Array.isArray(item.data)) return []
        return item.data
          .map((point) =>
            Array.isArray(point) ? Date.parse(String(point[0])) : Number.NaN
          )
          .filter(Number.isFinite)
      })
      if (!dates.length) return

      const min = Math.min(...dates)
      const max = Math.max(...dates)
      const zoomOptions = chart.current?.getOption().dataZoom
      const slider = Array.isArray(zoomOptions)
        ? zoomOptions.find((item) => item.type === "slider")
        : undefined
      if (!slider) return

      const timestamp = (value: unknown, fallback: number) => {
        if (typeof value === "number" && Number.isFinite(value)) return value
        if (typeof value === "string") {
          const parsed = Date.parse(value)
          if (Number.isFinite(parsed)) return parsed
        }
        return fallback
      }
      const start = timestamp(
        slider.startValue,
        min + ((max - min) * Number(slider.start ?? 0)) / 100
      )
      const end = timestamp(
        slider.endValue,
        min + ((max - min) * Number(slider.end ?? 100)) / 100
      )
      const formatDate = (value: number) =>
        getDateTimeFormatter("en-US", {
          timeZone: "America/New_York",
          month: "short",
          day: "numeric",
          year: "numeric",
        }).format(new Date(value))

      setZoomLabel(`${formatDate(start)} – ${formatDate(end)}`)
      if (labelTimeout.current) clearTimeout(labelTimeout.current)
      labelTimeout.current = setTimeout(() => setZoomLabel(null), 1200)
    }
    chart.current?.on("datazoom", showZoomLabel)
    const stopWatchingTheme = watchTheme(applyOption)
    return () => {
      stopWatchingTheme()
      chart.current?.off("datazoom", showZoomLabel)
      if (labelTimeout.current) clearTimeout(labelTimeout.current)
    }
  }, [option])

  return (
    <div ref={root} className={`relative ${className}`}>
      {zoomLabel && (
        <div
          role="tooltip"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 mx-auto w-fit rounded-md border bg-popover px-2 py-0.5 font-mono text-[10px] text-popover-foreground shadow-md"
        >
          {zoomLabel}
        </div>
      )}
    </div>
  )
}
