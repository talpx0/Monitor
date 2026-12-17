"use client"

import {
  BanIcon,
  MonitorIcon,
  MoonIcon,
  RotateCcwIcon,
  SunIcon,
} from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { Segmented } from "../ui-patterns/segmented"
import { crossFade } from "./cross-fade"
import { useCustomizer, useKitTheme } from "./customizer-provider"
import { findPreset } from "./presets"
import type { CustomizerSettings } from "./settings"

const RADIUS_OPTIONS = [
  { value: "0rem", label: "", icon: BanIcon, ariaLabel: "No radius" },
  { value: "0.375rem", label: "SM" },
  { value: "0.625rem", label: "MD" },
  { value: "0.875rem", label: "LG" },
]

/** A preset's own radius, snapped to the nearest option the panel offers. */
function nearestRadius(radius: string): string {
  const rem = radius.endsWith("px") ? parseFloat(radius) / 16 : parseFloat(radius)
  return RADIUS_OPTIONS.reduce((best, option) =>
    Math.abs(parseFloat(option.value) - rem) < Math.abs(parseFloat(best.value) - rem) ? option : best
  ).value
}

/** A theme's primary, secondary, accent and muted side by side. */
function Swatches({ colors }: { colors: readonly string[] }) {
  return (
    <span className="flex h-6 w-20 shrink-0 divide-x divide-white/60 overflow-hidden rounded-sm ring-1 ring-black/15 ring-inset dark:ring-white/20" aria-hidden>
      {colors.map((color, index) => (
        // The preset's own colours: data, not styling.
        <span key={index} className="h-full flex-1" style={{ backgroundColor: color }} />
      ))}
    </span>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </div>
  )
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** The panel's controls, loaded by `CustomizerPanel` the first time it opens. */
export default function CustomizerPanelBody() {
  const settings = useCustomizer((state) => state)
  const { presets, fonts } = useKitTheme()
  const fontLabel = (id: string) => fonts.find((font) => font.id === id)?.label ?? id
  const { theme, setTheme } = useTheme()
  const set = (patch: Partial<CustomizerSettings>) => settings.set(patch)
  const presetValue = settings.custom ? "custom" : settings.preset
  return (
    <>
    <div className="flex justify-end p-4 pb-3">
      <div className="-me-1.5 -mt-1 flex items-center">
        <IconAction label="Reset to defaults" onClick={() => settings.reset()}>
          <RotateCcwIcon />
        </IconAction>
      </div>
    </div>
    <ScrollArea className="h-[min(34rem,calc(var(--available-height)-5.5rem))]">
      <div className="flex flex-col gap-4 px-4 pb-4">
        <Section label="Theme preset">
          <Select
            value={presetValue}
            onValueChange={(value) => {
              if (value && value !== "custom") {
                // A theme comes with the radius it was designed for; the Radius control can still change it.
                crossFade(() => set({ preset: value as string, custom: null, radius: nearestRadius(findPreset(presets, value as string).radius) }))
              }
            }}
          >
            <SelectTrigger className="w-full" aria-label="Theme preset">
              <SelectValue>
                {(value: string) =>
                  value === "custom" ? (
                    "Imported theme"
                  ) : (
                    <span className="flex items-center gap-2">
                      <Swatches colors={findPreset(presets, value).swatches} />
                      {findPreset(presets, value).name}
                    </span>
                  )
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {presets.map((preset) => (
                  <SelectItem key={preset.id} value={preset.id}>
                    {/* The same row as the trigger's: the open list lays the selected item over it, so any difference shows as a jump. */}
                    <span className="flex items-center gap-2">
                      <Swatches colors={preset.swatches} />
                      {preset.name}
                    </span>
                  </SelectItem>
                ))}
                {settings.custom && <SelectItem value="custom">Imported theme</SelectItem>}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Section>

        <Section label="Font">
          <Select value={settings.font} onValueChange={(value) => value && set({ font: value as CustomizerSettings["font"] })}>
            <SelectTrigger className="w-full" aria-label="Font">
              <SelectValue>{(value: CustomizerSettings["font"]) => fontLabel(value)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {fonts.map((font) => (
                  <SelectItem key={font.id} value={font.id}>
                    {font.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Section>

        <Section label="Color mode">
          <Segmented
            aria-label="Color mode"
            value={(theme ?? "system") as "light" | "dark" | "system"}
            onChange={(mode) => crossFade(() => setTheme(mode))}
            options={[
              { value: "light", label: "Light", icon: SunIcon },
              { value: "dark", label: "Dark", icon: MoonIcon },
              { value: "system", label: "System", icon: MonitorIcon },
            ]}
          />
        </Section>

        <Section label="Radius">
          <Segmented aria-label="Radius" value={settings.radius} onChange={(radius) => set({ radius })} options={RADIUS_OPTIONS} />
        </Section>

        <Section label="Content width">
          <Segmented
            aria-label="Content width"
            value={settings.contentWidth}
            onChange={(contentWidth) => set({ contentWidth })}
            options={[
              { value: "contained", label: "Compact" },
              { value: "full", label: "Full" },
            ]}
          />
        </Section>

        <Section label="Scale">
          <Segmented
            aria-label="Scale"
            value={settings.scale}
            onChange={(scale) => set({ scale })}
            options={[
              { value: "sm", label: "SM" },
              { value: "md", label: "MD" },
              { value: "lg", label: "LG" },
            ]}
          />
        </Section>

        <Section label="Layout">
          <Segmented
            aria-label="Layout"
            value={settings.layout}
            onChange={(layout) => set({ layout })}
            options={[
              { value: "sidebar", label: "Sidebar" },
              { value: "top", label: "Top bar" },
            ]}
          />
        </Section>

        {settings.layout === "sidebar" && (
          <>
            <Section label="Sidebar variant">
              <Segmented
                aria-label="Sidebar variant"
                value={settings.sidebarVariant}
                onChange={(sidebarVariant) => set({ sidebarVariant })}
                options={[
                  { value: "sidebar", label: "Default" },
                  { value: "inset", label: "Inset" },
                  { value: "floating", label: "Floating" },
                ]}
              />
            </Section>
            <Section label="Sidebar collapse">
              <Segmented
                aria-label="Sidebar collapse"
                value={settings.sidebarCollapsible}
                onChange={(sidebarCollapsible) => set({ sidebarCollapsible })}
                options={[
                  { value: "icon", label: "Icons" },
                  { value: "offcanvas", label: "Hidden" },
                ]}
              />
            </Section>
          </>
        )}

        <Section label="Direction">
          <Segmented
            aria-label="Direction"
            value={settings.direction}
            onChange={(direction) => set({ direction })}
            options={[
              { value: "ltr", label: "LTR" },
              { value: "rtl", label: "RTL" },
            ]}
          />
        </Section>
      </div>
    </ScrollArea>
    </>
  )
}
