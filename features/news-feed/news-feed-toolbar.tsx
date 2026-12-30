"use client"

import { useState } from "react"
import { BookmarkIcon, LayoutGridIcon, ListIcon, NewspaperIcon, SearchIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { HeaderPortal } from "@/kit/shell/header-portal"

type NewsFeedToolbarProps = {
  publishers: string[]
  excludedPublishers: string[]
  onTogglePublisher: (publisher: string, checked: boolean) => void
}

export function NewsFeedToolbar({ publishers, excludedPublishers, onTogglePublisher }: NewsFeedToolbarProps) {
  const [activeTab, setActiveTab] = useState("topics")
  const [searchValue, setSearchValue] = useState("")
  const [layout, setLayout] = useState<"list" | "grid">("list")

  return (
    <HeaderPortal>
      <div className="contents" aria-label="News Feed toolbar">
        <Tabs value={activeTab} onValueChange={(value) => { if (value) setActiveTab(value) }} className="relative min-w-0 flex-none md:absolute md:inset-s-28 md:top-1/2 md:-translate-y-1/2">
          <TabsList className="h-9 gap-0.5 rounded-full bg-transparent p-0 md:h-10 md:gap-1">
            <TabsTrigger value="topics" className="h-8 flex-none rounded-full px-2 text-xs text-muted-foreground data-active:bg-muted data-active:text-foreground data-active:shadow-none dark:data-active:bg-muted/60 md:h-9 md:px-4 md:text-sm">Topics</TabsTrigger>
            <TabsTrigger value="companies" aria-label="Companies" title="Companies" className="h-8 flex-none rounded-full px-2 text-xs text-muted-foreground data-active:bg-muted data-active:text-foreground data-active:shadow-none dark:data-active:bg-muted/60 md:h-9 md:px-4 md:text-sm"><BookmarkIcon aria-hidden="true" /></TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="absolute inset-s-1/2 top-1/2 hidden min-w-0 -translate-x-1/2 -translate-y-1/2 items-center md:flex">
          <div className="flex h-10 w-80 max-w-[40vw] min-w-0 items-center rounded-full border border-input bg-background/40 px-1">
            <SearchIcon className="ms-2 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Input
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Search ticker or company..."
              aria-label="Search news by ticker or company"
              className="h-9 min-w-0 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
          </div>
        </div>

        <div className="relative flex flex-none items-center gap-1 md:absolute md:inset-e-4 md:top-1/2 md:-translate-y-1/2 md:gap-2">
          <div className="md:hidden">
            <Popover>
              <PopoverTrigger render={<Button type="button" variant="ghost" size="icon" className="size-7 rounded-[min(var(--radius-md),12px)]" aria-label="Search news" title="Search news" />}>
                <SearchIcon />
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-2">
                <Input
                  value={searchValue}
                  onChange={(event) => setSearchValue(event.target.value)}
                  placeholder="Search ticker or company..."
                  aria-label="Search news by ticker or company"
                  autoFocus
                />
              </PopoverContent>
            </Popover>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Switch to ${layout === "list" ? "grid" : "list"} layout`}
            aria-pressed={layout === "grid"}
            title={`Switch to ${layout === "list" ? "grid" : "list"} layout`}
            className="size-7 rounded-[min(var(--radius-md),12px)]"
            onClick={() => setLayout((current) => current === "list" ? "grid" : "list")}
          >
            {layout === "list" ? <LayoutGridIcon /> : <ListIcon />}
          </Button>

          <Popover>
            <PopoverTrigger render={<Button type="button" variant="outline" size="icon-sm" className="size-7 rounded-[min(var(--radius-md),12px)]" aria-label="Select publishers" title="Select publishers" />}>
              <NewspaperIcon />
            </PopoverTrigger>
            <PopoverContent align="end" className="flex max-h-[min(24rem,calc(100dvh-2rem))] flex-col overflow-hidden">
              <PopoverHeader className="shrink-0">
                <PopoverTitle>Publishers</PopoverTitle>
              </PopoverHeader>
              {publishers.length ? (
                <div className="panel-scroll-area min-h-0 flex-1 overflow-y-auto">
                  <div className="flex flex-col gap-1">
                    {publishers.map((publisher, index) => {
                      const id = `news-publisher-${index}`
                      return (
                        <label key={publisher} htmlFor={id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                          <Checkbox
                            id={id}
                            checked={!excludedPublishers.includes(publisher)}
                            onCheckedChange={(checked) => onTogglePublisher(publisher, checked === true)}
                          />
                          <span className="min-w-0 truncate">{publisher}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <p className="shrink-0 px-2 py-3 text-sm text-muted-foreground">No publishers available yet.</p>
              )}
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </HeaderPortal>
  )
}
