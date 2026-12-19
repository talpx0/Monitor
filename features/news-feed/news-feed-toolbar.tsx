"use client"

import { useState } from "react"
import { BookmarkIcon, LayoutGridIcon, ListIcon, NewspaperIcon, SearchIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

type NewsFeedToolbarProps = {
  publishers: string[]
  excludedPublishers: string[]
  onTogglePublisher: (publisher: string, checked: boolean) => void
}

export function NewsFeedToolbar({ publishers, excludedPublishers, onTogglePublisher }: NewsFeedToolbarProps) {
  const [activeTab, setActiveTab] = useState("topics")
  const [searchType, setSearchType] = useState("Ticker")
  const [searchValue, setSearchValue] = useState("")
  const [bookmarked, setBookmarked] = useState(false)
  const [layout, setLayout] = useState<"list" | "grid">("list")

  return (
    <section aria-label="News Feed toolbar" className="col-span-full min-w-0">
      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center">
        <Tabs value={activeTab} onValueChange={(value) => { if (value) setActiveTab(value) }} className="shrink-0">
          <TabsList className="h-10 gap-1 rounded-full bg-transparent p-0">
            <TabsTrigger value="topics" className="h-9 flex-none rounded-full px-4 text-sm text-muted-foreground data-active:bg-muted data-active:text-foreground data-active:shadow-none dark:data-active:bg-muted/60">Topics</TabsTrigger>
            <TabsTrigger value="companies" className="h-9 flex-none rounded-full px-4 text-sm text-muted-foreground data-active:bg-muted data-active:text-foreground data-active:shadow-none dark:data-active:bg-muted/60">Companies</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex h-10 min-w-0 flex-1 items-center rounded-xl border border-input bg-background/40 px-1">
          <Select value={searchType} onValueChange={(value) => { if (value) setSearchType(value) }}>
            <SelectTrigger aria-label="Search by" className="h-full w-28 shrink-0 rounded-none border-0 bg-transparent px-2 shadow-none focus-visible:ring-0 dark:bg-transparent dark:hover:bg-transparent">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Ticker">Ticker</SelectItem>
              <SelectItem value="Company">Company</SelectItem>
            </SelectContent>
          </Select>
          <Separator orientation="vertical" className="mx-1 h-5" />
          <SearchIcon className="ms-2 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <Input
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder={searchType === "Ticker" ? "Search ticker..." : "Search company..."}
            aria-label={searchType === "Ticker" ? "Search ticker" : "Search company"}
            className="h-9 min-w-0 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={bookmarked ? "Remove saved ticker" : "Save ticker"}
            aria-pressed={bookmarked}
            title={bookmarked ? "Remove saved ticker" : "Save ticker"}
            className="size-8 shrink-0"
            onClick={() => setBookmarked((current) => !current)}
          >
            <BookmarkIcon className={bookmarked ? "fill-current" : undefined} />
          </Button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Switch to ${layout === "list" ? "grid" : "list"} layout`}
            aria-pressed={layout === "grid"}
            title={`Switch to ${layout === "list" ? "grid" : "list"} layout`}
            className="size-10 rounded-lg"
            onClick={() => setLayout((current) => current === "list" ? "grid" : "list")}
          >
            {layout === "list" ? <LayoutGridIcon /> : <ListIcon />}
          </Button>

          <Popover>
            <PopoverTrigger render={<Button type="button" variant="ghost" size="icon" className="size-10 rounded-lg" aria-label="Select publishers" title="Select publishers" />}>
              <NewspaperIcon />
            </PopoverTrigger>
            <PopoverContent align="end" className="flex max-h-[min(24rem,calc(100dvh-2rem))] flex-col overflow-hidden">
              <PopoverHeader className="shrink-0">
                <PopoverTitle>Publishers</PopoverTitle>
              </PopoverHeader>
              {publishers.length ? (
                <div className="news-feed-panel-scroll min-h-0 flex-1 overflow-y-auto">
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
    </section>
  )
}
