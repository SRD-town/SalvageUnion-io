/**
 * Where a reader reports something wrong (ADR-057's public issues on
 * SU-SRD): a new issue on GitHub, its title and body filled in, so a crash or
 * a correction arrives saying where it came from. The reader sees it before
 * it is sent, and sends it under their own GitHub name.
 */

/** The public repository's issues, which "Suggest or report" files into too. */
export const ISSUES_URL = 'https://github.com/kith-town/SalvageUnion-io/issues'

/**
 * A new issue's page with `title` and `body` filled in, wearing a report's
 * labels (the feedback desk's, `kithtown/worker/feedback`), which GitHub keeps only for those who may triage.
 */
export function newIssueUrl({ title, body }: { title: string; body: string }): string {
  const query = new URLSearchParams({ title, body, labels: 'feedback,bug' })
  return `${ISSUES_URL}/new?${query.toString()}`
}

/** What a crash screen copies and reports: the error, where, which build and when. */
export function crashDetails(
  error: unknown,
  {
    route,
    build = import.meta.env.VITE_COMMIT_REF ?? 'unversioned',
    at,
  }: { route: string; build?: string; at: Date }
): string {
  const what = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  return [`Error: ${what}`, `Route: ${route}`, `Build: ${build}`, `Time: ${at.toISOString()}`].join(
    '\n'
  )
}
