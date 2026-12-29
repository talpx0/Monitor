"use client"

import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react"
import { createStore, useStore, type StoreApi } from "zustand"
import { persist } from "zustand/middleware"

import { THEME_CHANGE_EVENT } from "../shader/colour"
import {
  buildThemeCss,
  fontVariables,
  SCALE_SIZES,
  STORAGE_KEY,
  type CustomizerSettings,
  type KitTheme,
} from "./settings"

const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

interface CustomizerState extends CustomizerSettings {
  hydrated: boolean
  /** Whether the customizer panel is open. */
  panelOpen: boolean
  setPanelOpen: (open: boolean) => void
  set: (patch: Partial<CustomizerSettings>) => void
  reset: () => void
}

const CustomizerContext = createContext<{ store: StoreApi<CustomizerState>; theme: KitTheme } | null>(null)

function createCustomizerStore(defaults: CustomizerSettings) {
  return createStore<CustomizerState>()(
    persist(
      (set, get) => ({
        ...defaults,
        hydrated: false,
        panelOpen: false,
        setPanelOpen: (panelOpen) => set({ panelOpen }),
        set: (patch) => {
          set(patch)
          writeSidebarPreferenceCookies({
            sidebarOpen: patch.sidebarOpen ?? get().sidebarOpen,
            sidebarVariant: patch.sidebarVariant ?? get().sidebarVariant,
            sidebarCollapsible: patch.sidebarCollapsible ?? get().sidebarCollapsible,
          })
        },
        reset: () => {
          set({ ...defaults })
          writeSidebarPreferenceCookies(defaults)
        },
      }),
      {
        name: STORAGE_KEY,
        skipHydration: true,
        partialize: (state): CustomizerSettings => ({
          preset: state.preset,
          custom: state.custom,
          radius: state.radius,
          font: state.font,
          scale: state.scale,
          contentWidth: state.contentWidth,
          sidebarVariant: state.sidebarVariant,
          sidebarCollapsible: state.sidebarCollapsible,
          sidebarOpen: state.sidebarOpen,
          direction: state.direction,
        }),
        onRehydrateStorage: () => (state) => {
          if (!state) return
          writeSidebarPreferenceCookies(state)
          state.set({})
        },
      }
    )
  )
}

function writeSidebarPreferenceCookies(
  settings: Pick<CustomizerSettings, "sidebarOpen" | "sidebarVariant" | "sidebarCollapsible">
) {
  if (typeof document === "undefined") return
  const cookieOptions = "; Path=/; Max-Age=31536000; SameSite=Lax"
  document.cookie = `kit-sidebar-open=${settings.sidebarOpen}${cookieOptions}`
  document.cookie = `kit-sidebar-variant=${settings.sidebarVariant}${cookieOptions}`
  document.cookie = `kit-sidebar-collapsible=${settings.sidebarCollapsible}${cookieOptions}`
}

/**
 * Holds the customizer settings. Saved settings are applied to the page before
 * first paint by `CustomizerScript`; this provider takes over after hydration
 * and keeps the injected theme CSS and the `dir` attribute in sync.
 */
export function CustomizerProvider({ theme, children }: { theme: KitTheme; children: React.ReactNode }) {
  const [store] = useState(() => createCustomizerStore(theme.defaults))
  const [value] = useState(() => ({ store, theme }))

  useClientLayoutEffect(() => {
    const finishHydration = () => {
      store.setState({ hydrated: true })
    }
    const rehydration = store.persist.rehydrate()
    if (rehydration && typeof rehydration.then === "function") {
      void rehydration.then(finishHydration)
    } else {
      finishHydration()
    }
  }, [store])

  return (
    <CustomizerContext.Provider value={value}>
      <ThemeStyle store={store} theme={theme} />
      {children}
    </CustomizerContext.Provider>
  )
}

function ThemeStyle({ store, theme }: { store: StoreApi<CustomizerState>; theme: KitTheme }) {
  const settings = useStore(store)
  const css = buildThemeCss(settings, [...theme.presets], fontVariables(theme.fonts), SCALE_SIZES)

  // Shaders read theme colours into uniforms; tell them the theme changed once the new CSS is in.
  useEffect(() => {
    if (settings.hydrated) {
      window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
    }
  }, [settings.hydrated, css])

  useEffect(() => {
    if (!settings.hydrated) {
      return
    }
    document.documentElement.dir = settings.direction
  }, [settings.hydrated, settings.direction])

  return settings.hydrated ? <style id="kit-customizer">{css}</style> : null
}

function useCustomizerContext() {
  const context = useContext(CustomizerContext)
  if (!context) {
    throw new Error("useCustomizer must be used inside CustomizerProvider.")
  }
  return context
}

export function useCustomizer<T>(select: (state: CustomizerState) => T): T {
  return useStore(useCustomizerContext().store, select)
}

/** The template's theme config: its presets, fonts and defaults. */
export function useKitTheme(): KitTheme {
  return useCustomizerContext().theme
}
