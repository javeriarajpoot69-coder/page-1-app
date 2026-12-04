// Shown instantly while the account page loads its data
export default function AccountLoading() {
  return (
    <main className="min-h-screen bg-stone-50">
      <div className="bg-stone-900">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-12">
          <div className="h-20 w-20 animate-pulse rounded-full bg-stone-700" />
          <div className="space-y-3">
            <div className="h-3 w-24 animate-pulse rounded bg-stone-700" />
            <div className="h-8 w-64 animate-pulse rounded bg-stone-700" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl space-y-4 px-6 pt-10">
        <div className="h-6 w-40 animate-pulse rounded bg-stone-200" />
        <div className="h-32 animate-pulse rounded-2xl bg-stone-200" />
      </div>
    </main>
  );
}