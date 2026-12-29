import { buildThemeCss, fontVariables, SCALE_SIZES, STORAGE_KEY, type KitTheme } from "./settings"

/**
 * Apply the saved palette from the document head, before the app's first paint.
 * Keeping this in the root layout's <head> mirrors the template's bootstrap
 * ordering and avoids a frame of the default palette on refresh.
 */
export function CustomizerScript({ theme }: { theme: KitTheme }) {
  return <script id="kit-customizer-script" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: customizerScriptSource(theme) }} />
}

/**
 * The boot script as source text: reads the saved settings and writes their
 * CSS before the first paint. The Next.js root layout inlines it via `next/script`;
 * a Vite app runs it from its entry before rendering
 * (`bootCustomizer`).
 */
export function customizerScriptSource(theme: KitTheme): string {
  const presets = theme.presets.map(({ id, light, dark }) => ({ id, light, dark }))
  return `(function(){try{var raw=localStorage.getItem(${JSON.stringify(STORAGE_KEY)});if(!raw)return;var saved=JSON.parse(raw).state;if(!saved)return;var cookieOptions="; Path=/; Max-Age=31536000; SameSite=Lax";if(typeof saved.sidebarOpen==="boolean"){document.documentElement.setAttribute("data-sidebar-open",String(saved.sidebarOpen));document.cookie="kit-sidebar-open="+saved.sidebarOpen+cookieOptions;}if(saved.sidebarVariant==="sidebar"||saved.sidebarVariant==="inset"||saved.sidebarVariant==="floating")document.cookie="kit-sidebar-variant="+saved.sidebarVariant+cookieOptions;if(saved.sidebarCollapsible==="offcanvas"||saved.sidebarCollapsible==="icon")document.cookie="kit-sidebar-collapsible="+saved.sidebarCollapsible+cookieOptions;var build=${buildThemeCss.toString()};var style=document.createElement("style");style.id="kit-customizer-boot";style.textContent=build(saved,${JSON.stringify(presets)},${JSON.stringify(fontVariables(theme.fonts))},${JSON.stringify(SCALE_SIZES)});document.head.appendChild(style);if(saved.direction)document.documentElement.dir=saved.direction;}catch(e){}})()`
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
