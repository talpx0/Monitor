import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function LoadingGovernmentTimeline() {
  return (
    <div
      className="flex flex-col gap-4"
      role="status"
      aria-label="Loading government timeline"
      aria-busy="true"
    >
      <div className="min-w-0 overflow-hidden rounded-3xl border bg-background text-sm">
        <div className="flex h-12 items-center gap-3 border-b px-4">
          <Skeleton className="h-7 w-24 rounded-md" />
          <Skeleton className="h-7 w-24 rounded-md" />
          <Skeleton className="ms-auto size-7 rounded-md" />
        </div>
        <div className="grid h-80 grid-cols-[minmax(150px,240px)_minmax(0,1fr)]">
          <div className="space-y-4 border-e p-4">
            <Skeleton className="h-4 w-28" />
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="flex h-7 items-center gap-2">
                <Skeleton className="size-3 rounded-sm" />
                <Skeleton className="h-3.5 w-32 max-w-full" />
              </div>
            ))}
          </div>
          <div className="relative overflow-hidden p-4">
            <div className="grid h-full grid-cols-5 gap-2">
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className="h-full opacity-40" />
              ))}
            </div>
            <Skeleton className="absolute left-[8%] top-[27%] h-5 w-[36%] rounded-sm" />
            <Skeleton className="absolute left-[42%] top-[48%] h-5 w-[43%] rounded-sm" />
            <Skeleton className="absolute left-[19%] top-[69%] h-5 w-[31%] rounded-sm" />
          </div>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="min-h-128 min-w-0 gap-0 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 border-b pb-3">
            <Skeleton className="h-8 w-44 rounded-md" />
            <Skeleton className="h-8 w-40 rounded-md" />
          </div>
          <div className="divide-y">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="space-y-2 px-2 py-4">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-4 w-3/4 max-w-xl" />
                <Skeleton className="h-3 w-28" />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Subcategory coverage</CardTitle>
            <CardDescription>Loading configured sources and announcements…</CardDescription>
          </CardHeader>
          <div className="space-y-3 px-4 pb-4">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="flex items-center justify-between gap-3">
                <Skeleton className="h-3.5 w-36" />
                <Skeleton className="h-5 w-10 rounded-full" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
