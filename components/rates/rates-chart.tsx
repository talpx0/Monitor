"use client"

import { useEffect, useRef } from "react"
import * as echarts from "echarts"

export function RatesChart({ option, className = "h-80" }: { option: echarts.EChartsOption; className?: string }) {
  const root = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  useEffect(() => {
    if (!root.current) return
    chart.current = echarts.init(root.current)
    const resize = () => chart.current?.resize()
    window.addEventListener("resize", resize)
    return () => { window.removeEventListener("resize", resize); chart.current?.dispose(); chart.current = null }
  }, [])
  useEffect(() => { chart.current?.setOption(option, true) }, [option])
  return <div ref={root} className={className} />
}
