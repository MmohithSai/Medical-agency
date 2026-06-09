import { Page } from './AppShell'

export function Placeholder({ title, note }: { title: string; note: string }) {
  return (
    <Page title={title}>
      <div className="card px-8 py-16 text-center">
        <div className="eyebrow mb-2">Coming soon</div>
        <div className="text-[16px] font-medium mb-1">{title} is being built</div>
        <p className="text-[13px] text-[var(--color-mute)] max-w-md mx-auto">{note}</p>
      </div>
    </Page>
  )
}
