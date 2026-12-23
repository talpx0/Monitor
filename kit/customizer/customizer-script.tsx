import { buildThemeCss, fontVariables, SCALE_SIZES, STORAGE_KEY, type KitTheme } from "./settings"

/**
 * Apply the saved palette from the document head, before the app's first paint.
 * Keeping this in the root layout's <head> mirrors the template's bootstrap
 * ordering and avoids a frame of the default palette on refresh.
 */
export function CustomizerScript({ theme }: { theme: KitTheme }) {
  return (
    <script
      id="kit-customizer-script"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: customizerScriptSource(theme) }}
    />
  )
}

/**
 * The boot script as source text: reads the saved settings and writes their
 * CSS before the first paint. The Next.js root layout inlines it via `next/script`;
 * a Vite app runs it from its entry before rendering
 * (`bootCustomizer`).
 */
export function customizerScriptSource(theme: KitTheme): string {
  const presets = theme.presets.map(({ id, light, dark }) => ({ id, light, dark }))
  return `(function(){try{var raw=localStorage.getItem(${JSON.stringify(STORAGE_KEY)});if(!raw)return;var saved=JSON.parse(raw).state;if(!saved)return;if(saved.layout&&saved.layout!==${JSON.stringify(theme.defaults.layout)}){document.documentElement.setAttribute("data-kit-layout-pending","");var gate=document.createElement("style");gate.id="kit-customizer-layout-boot";gate.textContent="html[data-kit-layout-pending] [data-app-shell]{visibility:hidden}";document.head.appendChild(gate);}var build=${buildThemeCss.toString()};var style=document.createElement("style");style.id="kit-customizer-boot";style.textContent=build(saved,${JSON.stringify(presets)},${JSON.stringify(fontVariables(theme.fonts))},${JSON.stringify(SCALE_SIZES)});document.head.appendChild(style);if(saved.direction)document.documentElement.dir=saved.direction;}catch(e){}})()`
}

/**
 * The same boot for a client-rendered app (Vite): call it in the entry file
 * before `createRoot(...).render(...)`. Nothing is on screen yet, so the saved
 * preset is in place for the first paint.
 */
export function bootCustomizer(theme: KitTheme): void {
  if (document.getElementById("kit-customizer-script")) {
    return
  }
  const script = document.createElement("script")
  script.id = "kit-customizer-script"
  script.text = customizerScriptSource(theme)
  document.head.appendChild(script)
}
