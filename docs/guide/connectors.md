# Connectors

In the Nest, Connections is a triage list beside the selected detail. Repository marks identify
rows, the detail shows the change bar and individual checks, and **Refresh** sits beside the sync
status. Checks start open; your later disclosure choice survives refresh. Narrow windows open
detail as a separate view and return to the selected row. Merging still needs its own confirmation.

Connectors put news from outside services on the island. Each one is off until you switch it on in
**Settings → Repositories and issues**.

## Gitea

In **Settings > Repositories and issues**, enter your instance's HTTPS base URL (including its port or
subfolder, for example `https://git.example.com:8443/team/`) and an access token with
`read:user`, `read:issue` and `read:repository` scopes, plus `read:actions` for repositories
using Actions. Do not append `/api/v1`. Save the
connection, then switch **Gitea** on separately. No CLI installation is required.

![Connections with GitHub on: its sections and repositories on the left, the Inbox with two pull requests to review and two of yours, one with a failing check, and the selected one's detail with Review with Zeca and its running checks](../assets/nest-connections.png)

The URL and token are stored together in the OS keyring. The token never enters settings files or snapshots.
Settings can display the URL but never reads back the token. A blank token retains the saved
one only for the same URL. Turn Gitea off before editing or removing the connection; changing
the URL requires a token. HTTP and untrusted TLS certificates are unsupported.

Vults reads your account, open pull requests and review requests, including diff sizes, requested
users/teams, review decisions and individual checks. Native Actions jobs are bound to the exact
commit, run and attempt. Stale, dismissed or wrong-head approvals do not become current approvals;
active requested changes remain visible. Review ordering uses submission time, not creation ID.

Default-branch checks and the latest release are read from ten recently updated owned/contributed
repositories. Actions and Releases have their own tabs. Drafts and prereleases keep their native
state. Links stay under the configured HTTPS instance, including ports, subfolders and encoded tags.
Remote writes, merges and live Gitea chat tools remain pending in the parity work.

Each GET has its own network admission, daily budget charge and local trace. Normal small polls
wait five minutes; active checks may refresh sooner. Larger polls wait at least 36 seconds per
request from the preceding complete poll, reserving room below the existing 3,000/day hard gate.
Manual refreshes also use that gate. The first complete poll establishes a baseline; later review,
CI and approval changes become alerts. Connection/account or snapshot-format changes rebaseline.

Complete PR/review/check/Actions lists are bounded to five pages of at most 100 items. Missing or changing total counts,
duplicate entries, incomplete data, failed requests and exhausted budgets never replace the last
complete snapshot with partial results. The client verifies TLS, follows no redirects, ignores
proxy environment settings, caps each response at 1 MiB and each poll at one minute. Last account,
sync time and errors appear in Settings. Snapshots in `connectors/gitea.json` contain titles,
repository names, links and account metadata, without credentials.

Unknown, canceled and skipped results never become successful jobs. Missing Actions API coverage
cannot yield a passing summary. A failed or budget-refused enrichment never publishes a partial board.

Validation uses synthetic local API fixtures and renderer checks. Acceptance against a real
self-hosted instance remains pending until an instance is available.

## GitLab

The GitLab connector is read only and supports **GitLab.com**. Install the GitLab CLI (`glab`),
sign in with `glab auth login --hostname gitlab.com`, then enable **GitLab** in
**Settings > Repositories and issues**. Vults uses the CLI's login without reading or saving its token.

One query checks your open merge requests, requests for your review and each current head pipeline.
Details include added/removed lines, changed-file counts, reviewers and up to 30 individual jobs
from that exact head pipeline. Requested changes take priority over an aggregate approval. Manual
jobs remain waiting; canceled/skipped jobs never become successful jobs.

The same query reads default-branch pipelines and the latest release from the ten most recently
active projects you contributed to. Archived projects are excluded. **Pipelines** and **Releases**
tabs show those rows; future public releases are not mislabeled as drafts. Upgrading to this richer
snapshot establishes a new baseline once, without replaying old news.
It runs every five minutes, or every minute while a pipeline is running. The first successful check
records a baseline; later review requests, pipeline failures/recoveries and required approvals become
alerts. The account from the last successful check is shown in Settings. Changing accounts starts a
new baseline and replaces the old account's rows.

The Connections card uses **Merge requests**, with links back to GitLab. It offers no merge or other
remote write. Live job logs, live chat tools, writes and self-managed instances remain pending in the parity
work. A missing, skipped, canceled, scheduled, manual or mismatched-commit pipeline is unknown,
not passing. Having no required approvals does not invent an approval.

Each merge-request group is limited to 50 items, requested reviewers and approvers to 20 each, and jobs to 30 per
pipeline. If GitLab reports another detail page, missing data or GraphQL errors,
Vults keeps the previous complete snapshot and shows an error. It also bounds CLI output and waiting
time, backs off on errors and respects rate limits. Each poll uses the connector's independent switch,
3,000-request daily budget and local request trace; paused or locked Vults makes no new poll.
No personal account or live-service acceptance is claimed by the offline fixture tests.

## Cached GitLab and Gitea chat reads

In **Settings > Repositories and issues**, under GitLab's or Gitea's **What Zeca can do**, turn on **Read
the latest board** (`gitlab_snapshot` or `gitea_snapshot`) separately.
Both are off by default and require their connector to be on. Supported companion API
chats and realtime voice can read the existing board without a CLI call, keyring access, network
request or budget charge. Each call rechecks permission, pause and lock state. Reconnecting Gitea
rejects rows from the previous credential generation until a fresh complete board is available.

Results identify their provider and `source.mode: cached_snapshot`; freshness is explicitly unknown.
They contain the cached MR/PR, reviewer, check/job, branch and release rows, with secrets redacted.
The result stays valid JSON within the chat's 16 KiB limit; `truncated` and `coverage` identify omitted
rows. Tool activity is recorded in the existing chat traces. These controls grant no remote writes,
live reads, CLI command access or specialist access.

### Profile snapshot permissions

Developer and Reviewer have separate **Cached GitLab snapshot** and **Cached Gitea snapshot**
controls in their agent profiles. Enter one repository path, then enable its cached read. A first
successful, non-empty connector board is required to identify the account. GitLab accepts subgroup
paths; Gitea uses `owner/name`. Disabling access works even with the connector off.

Each grant binds the profile, service, repository, host, account ID and a changing permission version.
Gitea also binds the credential generation. The profile receives only the selected repository's
cached rows in supported API chats; it inherits no companion or other profile permissions. Archived
profiles, paused/locked sessions, disabled connectors, changed accounts/connections and revoked or
replaced grants reject reads. Enabling again cannot revive an older tool instance. The chat header
shows the selected repository and account and explains when the executor cannot use these tools.
This adds no live reads or remote actions. GitLab's account-ID snapshot upgrade rebaselines once.

## GitHub

Every five minutes it checks, and every minute while CI checks are still running:

- your open pull requests: checks failed or passed, approved, changes requested;
- pull requests where your review is requested;
- the checks on the default branch of the ten repositories you own that were pushed most recently,
  and the latest release of each.

The same single query also brings what Room's **Connections** tab shows of each row: a pull
request's branch, size, reviewers and last update, and each check by name ([The Nest](nest.md#connections)).
Releases are only listed there: never an alert, never on the island.

It uses the GitHub CLI you are already logged into (`gh auth login`), so Vults never sees a token.
The first check only learns how things are; alerts start with the next change. Click an alert to
open it on GitHub, × to dismiss it. Passing checks replace a failure, and a newer review decision
the older one.

After an error it tries again when a GitHub rate limit resets, as GitHub says (asked in one more
request; between 1 and 60 minutes, 15 when GitHub does not say), in 10 minutes when `gh` is missing,
signed out or refused access (a missing permission, an organization's SAML sign-in), and in 4 to 15
(doubling) otherwise. Opening the island or the card checks sooner when the
last check is over a minute old, except under a rate limit. GitHub is checked at most 3,000 times a
day; past that, **Settings → Repositories and issues** says **Budget spent**. If GitHub returns partial data
(for example, a repository protected by SAML), Vults keeps the last complete snapshot and shows an
error. It does not treat missing fields as proof that a pull request or repository is absent.

### Check access

When GitHub does not answer as you expect, **Settings → Repositories and issues → GitHub → Check access**
asks `gh` which account it uses and, if you type a repository as `owner/name`, what that account may
do there. It tells apart: `gh` not installed, not signed in, a login GitHub refused (expired or
revoked), the rate limit, an organization that requires single sign-on, a read that is forbidden,
and a repository that does not exist or is private to this account (GitHub answers both the same
way). For a repository it reads, it says whether you can push and whether it is archived.

It works with the connector off, so it can explain why turning it on fails. Each click makes at most
two reads, traced like any request, up to 20 checks a day. Only the cause is shown: never what `gh`
printed, a token or a header. When the check fails, the last account that worked is marked as one
that may no longer work.

### The GitHub card

Once GitHub has answered, **Now** in Quick gathers the rows that need an action. A row opens
its selected detail in the Nest's **Connections**; **Open in GitHub** there opens its link.
Connections keeps the full list, including quieter rows and releases. It reads in three panes: a
rail with each connection that is on (its mark, account and a ring for how its sync goes, said in
words beside the account when it is not simply synced), the chosen one's views (Inbox, Pull requests, Actions, Releases, Issues) and
its repositories, each with its checks' dot and the flock's sessions working there; then the list;
then the detail. **Repositories**, the first view, shows every repository of the connection as a
card, the failing first: its checks (what failed, by name), its open pull requests, its latest
release, when it last changed and the flock's sessions working there; a card opens that repository's
items. A repository under **Filter by repository** in the rail shows only its rows, Issues included (it searches that repository
alone); **All repositories** at the top of that list, or the chip beside the search that names the
filter, shows them all again.
A connection that is off stays out of the rail: it is turned on in Settings or in the first-run
setup, and **Add a connection** at the rail's end opens Settings. The rail folds to its marks with
the button at its top; a click on the chosen connection closes or opens its views and repositories,
and **Repositories** closes on its own. This layout is kept on this computer.
With two or more connections on, **All connections** leads the rail: one Inbox across all of them,
grouped as usual (review requests, your pull and merge requests, failing), each row with its
connection's mark, and a search that finds rows by a connection's name too. Views and
repositories belong to one connection, so choose one to see them. A connection whose first check
failed says why beside the list, with the command that fixes it. Below 900 px the rail becomes a
strip of connections and views, and a row opens its detail as a view of its own, with a way back:

![The GitHub card: your pull requests, a review waiting, default branches, and a failed check below](../assets/island-github-card.png)

- **Your pull requests**, most recently updated first: a dot for the checks (green passing, amber
  running, red failing) and the review (*Approved* or *Changes requested*);
- **Waiting for your review**;
- **Default branches**: the latest commit on each, with how its checks went. Repositories without
  checks are left out.

Select a row for its detail, then choose **Open in GitHub** to follow its link. When a pull request is merged or closed, or a review request
withdrawn, its alerts go with it.

The detail of a pull request also reads it from GitHub, on opening it: its state, who opened it
and when, labels in their colors, assignees, the description, reactions, the issues it closes and
its activity (comments, reviews, labels, commits, merges), the newest last with **Load older
activity** above. The text is the author's: it is drawn as text, never run. This read goes through
`gh`, only with the GitHub connector on, and counts in its daily requests.

The **Issues** tab lists the GitHub issues in your repositories, whoever opened them, grouped by
repository: **Open issues**, **Closed issues** or **All issues**; under **Filters**, in your
repositories, involving you, assigned to you, opened by you or mentioning you;
recently updated or newest first. The search box asks GitHub on **Enter** (`repo:` and `label:` work
there as on GitHub), the label menu filters what is loaded, and **Load more** brings the next page.
An issue opens in the same detail as a pull request, with **Open in GitHub** and
**Ask Zeca about it**. The tab searches when it opens and when a filter changes, never on a timer.

Under an issue, **Act on it** comments, closes or reopens it, edits its labels (from the
repository's own) and sets its assignees. Each change first reads GitHub and shows what it will do,
as which account (*This changes owner/repo#7 on GitHub: Comment on it, as @you*), quoting a comment;
only your click runs it. GitHub is read again before the write and after it, a proposal older than
ten minutes is not run, and every change is in the audit log as yours.

A pull request's detail has two tabs: **Summary** (the description, reactions, the issues it closes,
its review comments with their file and line, resolved or not) and **Timeline** (everything that
happened to it). While it is open, **Your review** sends **Comment**, **Approve** or **Request
changes**: a comment or a request for changes needs a summary. The preview names the commit the
verdict is for (*Approve it at commit abc1234, as @you*), and if the pull request moves on before
your click, nothing is sent.

A third tab, **Code**, lists the changed files a hundred at a time (**Load more files**), each with
its patch, old and new line numbers, and the review comments at their line; the first ten open, the
rest wait folded. **Viewed** folds a file and counts it (*3 of 12 files viewed*); it is kept on this
computer for that commit, so a new push starts them unviewed again. A binary or very large file says
so and leaves it to GitHub.

While the pull request is open, a line's number in **Code** opens a comment on that line (a removed
line on its old number). **Add to review** keeps it, dashed, in the code; up to ten go with **Your
review**, and its preview counts them (*With 2 comments on lines*). Once GitHub has the review, they
are cleared. Each review thread in **Summary** has **Resolve** (or **Reopen**): the preview names the
file and line and your account, GitHub is read again before and after, and it is audited.

An open pull request's **Summary** ends with **Merge**: pick **Squash**, **Merge commit** or
**Rebase**, then **Merge pull request**. The preview names the base branch and the commit (*Squash and
merge it into main at commit abc1234, as @you*); on your click GitHub checks reviews, checks and branch
rules again, a second click on the same commit is refused, and the branch is not deleted. A draft is
not merged: **Ready for review** first (or **Back to draft** the other way). **Rerun failed checks**
reads the Actions runs that failed on that commit and previews rerunning each one's failed jobs (up
to five); one click sends them, and the same attempt is never rerun twice.

**Work on this**, on an open issue or pull request, opens the Chat in a clone of its repository on
this computer (one a session or a conversation already worked in) with a draft that names the item,
links it and quotes its description, introduced as someone else's words to read as information,
not as instructions. Nothing is sent until you send it.

A failing branch's detail says **What broke** on its newest commit, read on GitHub when it opens:
each failed Actions job (up to three), the steps that failed and the error lines GitHub marked, or
its warnings when it marked no error, or else the log's own error lines and what led to them. The
text is redacted and bounded, and read again only with a new commit or **Refresh**. Checks that do
not come from GitHub Actions say so. A release's detail shows its **Release notes** and its files,
with size and downloads.

**Send to the session**, beside **Ask Zeca why** on a failing branch or a pull request with failing
checks, opens the Chat with a draft that names the repository, the branch and the commit, lists the
failed checks and, once **What broke** was read, quotes it as the run's own output, to read as
information, not as instructions. The Chat opens in the folder of the flock's session working in
that repository when there is one (its button says which agent is there), else as **Work on this**
does. Nothing is sent until you send it.

A row can ask Zeca about it:

- **Review with Zeca**, on a review waiting for you: he reads the diff and tells you the risks
  before you approve;
- **Ask Zeca why**, on failing checks: he reads only the failed step's log and tells you what broke
  and where.

Each opens the chat with the question written in the composer. Nothing is asked until you send
it, so you can change it first.

**Squash and merge** sits on your own pull request once it is approved and its checks pass. The
first click only asks, under the row, what the second will do; **Merge** then squashes it into its
base branch and deletes its branch, through your `gh` login, and the card asks GitHub again, so it
leaves with the next answer. It merges only the commit the card showed green: if someone pushed
since, GitHub refuses. If GitHub refuses (a branch rule, a conflict), the row says why. Each merge writes a line
in the local trace, and nothing else is merged on its own.

**Seen** on quiet Now news hides that row until its checks, review or title changes. **Mark all
seen** does this for all quiet connection news in Now. Requests and failures remain visible;
marking seen never approves, merges or changes GitHub. The Nest's Connections keeps the rows: its
Inbox folds them under **Seen**, offers **Mark all as seen**, and says **All caught up** when nothing
new is left. A row whose checks fail names the check that failed (*secrets failed*).
The marks are stored on this computer only.

A failed connector poll keeps the last loaded rows and the last-sync/error message in Connections.
A permission card stays in front of Quick until answered or explicitly skipped; Now opens afterward.

What the last check saw (the titles, links and check states the card shows, nothing else) is kept
in `connectors/github.json` in the app's data folder (`~/.local/share/vults/` on Linux), so a
restart does not alert again about old news.


### What Zeca can do

What Zeca may do with each connection is chosen in **Settings > Repositories and issues**, under each
card's **What Zeca can do**; the button of the same name in Connections opens it. **Read the latest
board** (`github_snapshot`) reads the last synced card without a request and is available in API Chat and realtime voice. In supported API Chat providers,
`github_account` identifies the account and host selected by `gh`, `github_search_repositories`
finds repositories visible to that account, and `github_repository` reads metadata for one exact
accessible repository. **Read GitHub and propose changes** (`github_work_item`) reads one issue or pull request by exact repository and
number. Pull requests
include bounded files, latest reviews, inline review threads, checks and merge-readiness fields.
Separate tools read a pull request diff, Actions runs, jobs and redacted logs, or active rules for
one branch. Each operation fetches only its own context. Live GitHub reads share a switch that is
off by default and requires the GitHub connector to be on. Both choices are saved on this computer
and checked on every call, including already-open conversations. A failed save restores the
previous choice. Neither choice silently enables the GitHub connector.

The cached snapshot makes no GitHub request. Each live read goes through the shared network gate
and local trace. Search returns at most ten repositories per cursor page. Discussion returns
five comments per page; changed files, reviews, review threads and checks have separate cursors
and bounded pages. Actions runs and jobs return ten items per page; branch rules return at most
100 per page. Diffs and job logs are separate reads capped at 48 KiB of returned text, with log
secrets redacted. Chat reduces oversized diff/log text further to keep its 16 KiB JSON envelope
valid and marks that coverage as partial; other oversized context fails explicitly. Results
include repository, source URL when GitHub supplies one, retrieval time and explicit page or
byte coverage. A partial GraphQL response or malformed page fails instead of being presented as
complete. Every page is separately budgeted. Job logs verify that the job belongs to the exact
run attempt; the job lookup and log download each pass the gate. Each switch says how often it was
used in the last 24 hours and when last; Activity's traces keep every call. Live reads and connector polling share a 3,000-request
limit per 24 hours. CLI command access is controlled separately in Chat.

The full live-read tools are offered only in Zeca's API Chat for Anthropic, OpenAI, Google
Gemini, OpenRouter, Groq, DeepSeek, Mistral and xAI. Local Ollama and LM Studio, CLI chats and
specialist chats do not receive them. Each result's `source.mode` distinguishes `live` from
`cached_snapshot`; Activity records the same mode with the tool input. A successful live read
marks the conversation as containing outside content, so the existing approval policy can
restore cards.

In supported API Chat providers, Zeca can propose creating or editing an issue, posting or
editing a comment, adding or removing labels, replacing assignees, and closing or reopening an
issue. Every operation is a distinct tool and opens the existing approval card with the
repository, issue, operation and exact requested content. The card cannot be saved as an
**Always** choice. Before the click, Vults reads the active account, host and current target and
checks repository write permission; after the click it repeats those checks and refuses stale
targets or changes to the approved request. The binding includes immutable account, repository,
issue and comment IDs. Pull requests cannot be changed through these issue tools. Writes
currently require repository push access and a repository that is not archived. Duplicate checks
read up to 1,000 issues or comments; if coverage is incomplete, perform the change on GitHub
instead. A new issue also keeps a durable receipt in the local audit log, by account, repository
and exact content, since GitHub's search shows a new issue only a while later: the same issue is
not sent again, across restarts, unless GitHub refused it or an uncertain send is 15 minutes old
(by then the search above finds it if it landed).

After a write, Vults reads the target again and reports only a verified result. If a request
fails or times out, it rereads the target and never blindly repeats the write. A comment that is
already present and other exact duplicate changes are rejected. Every approved attempt records
its request hash and outcome in the local audit log; cancellation records an uncertain outcome.
These operations use the same off-by-default live GitHub switch, connector switch, request
budget and network gate as live reads. The existing confirmed **Merge** action on your pull
request remains available in Connections.

### Pull request changes

The same live GitHub switch also enables typed proposals in supported API Chat providers:

- `github_pull_request_create` creates a PR or draft from two existing branches in the same
  repository, with an exact title, body and draft choice.
- `github_pull_request_edit` changes the title, body or base branch.
- `github_pull_request_ready` marks a draft ready for review; this may request code owners.
- `github_pull_request_draft` converts an open PR back to a draft.
- `github_pull_request_request_reviewers` requests the exact user logins and team slugs shown
  on the card. Review requests notify their recipients.
- `github_pull_request_review_comment`, `github_pull_request_review_approve` and
  `github_pull_request_review_request_changes` submit distinct review decisions with the exact
  approved body and optional inline comments. Approval of a conversational draft never submits
  a review; each decision requires its own human card.

The card shows the repository, target PR, current base/head refs and commit SHAs, exact content
and recipients. The service rechecks the active account, repository permission, target identity,
refs and review context immediately before execution. Review submissions send the approved head
SHA as `commit_id`. Inline comments require a current changed file, `LEFT` or `RIGHT` side and
an existing line in its current text patch. Stale lines, unavailable patches and right-side
comments on removed files are rejected.

Changes to existing PRs require an open PR with its head in the same repository. Fork heads
are rejected; creating branches or pushing commits is not part of these operations. A request
may contain up to ten single-line inline comments. Each context or duplicate collection follows up to
1,000 items; incomplete coverage refuses the operation. An existing pending review must be
finished or discarded on GitHub first, so its content is never silently reused.

Every change uses the existing human card, per-request network gate and audit log. The remote
state is read again after execution, including after a timeout or request error, without blindly
repeating the write. If refs or remote state change during a request, the result may be uncertain
and must be inspected before retrying. Readback verifies a result; it cannot make branch-based
GitHub endpoints atomic. Merge proposals use the separate controls described below.

### Actions controls

In supported API Chat providers, `github_actions_run` reads the latest workflow run, or an exact
historical attempt when `attempt` is provided. Runs and jobs report queued, running, waiting,
cancelled and completed phases explicitly. Logs are secret-redacted, limited to 48 KiB with an
explicit truncation flag, and further bounded by Chat's 16 KiB tool-result limit. Unavailable logs
are reported as unavailable, never as an empty successful log.

Each control requires its own human card with repository, run ID, latest attempt and exact commit:

- `github_actions_rerun_failed` reruns failed jobs and their dependent jobs.
- `github_actions_rerun_run` reruns the entire workflow, including jobs that already passed.
- `github_actions_rerun_job` reruns one selected failed job and its dependent jobs; `jobId` is required.
- `github_actions_cancel` requests normal cancellation of an active attempt.

Reruns can consume Actions minutes. Debug logging is disabled. Dependency IDs are not enumerated by
the API; the card explicitly includes dependent jobs in its scope. Vults never force-cancels a run
or approves a deployment through these tools. The account, immutable repository identity, attempt,
commit and selected scope are checked again after approval. Repository push access is required;
GitHub can still reject a token without Actions write permission.

An accepted request is not necessarily completed. Results distinguish `verified`,
`accepted_pending_verification`, `rejected`, `uncertain` and `completed_without_cancellation`, and
include the observed run phase. A verified rerun means a new attempt was observed, not that its
jobs passed. A cancellation is verified only when that exact attempt is observed cancelled.
Every request uses the existing connector/live-tool switches, budget and network gate.

Before sending a control, Vults atomically records a durable receipt in the local audit log.
All rerun variants share one receipt per host, immutable repository, run and attempt; cancellation
has a separate receipt. Reservations survive restart. Accepted, reserved and uncertain controls
cannot be sent again for that attempt. A definite rejection permits a fresh proposal and human
approval. So does an uncertain or interrupted control, 15 minutes later, when a fresh read shows
the same attempt still latest and in the same state, so the control did not take effect; an
accepted one never does. Vults rereads after a request without repeating the POST. If verification is pending or
unavailable, inspect the latest run on GitHub rather than resending the control.

### Safe merge and branch deletion

In supported API Chat providers, `github_pull_request_merge` proposes a merge with the exact
repository, PR number, lowercase 40-digit `headSha` and `method` (`merge`, `squash` or `rebase`).
The existing human card shows the account, refs, commits, checks, review decision and applicable
rules. It cannot become an Always rule. After the click, Vults rereads the account, permissions,
head/base commits, readiness, active rulesets and classic branch protection. A changed binding
requires a new card. Failing or pending checks, missing reviews, unresolved discussions, conflicts,
unknown readiness and incomplete coverage refuse the proposal. Fork heads and stacked PRs are
not supported. Check and discussion coverage is limited to 100 entries each; active rules to
1,000. Missing permission to inspect protection fails closed.

Merges use GitHub's asynchronous merge API (version `2026-03-10`) with the approved head SHA and
`bypass_rules: false`. Older servers without this API are unsupported; Vults does not fall back
to an unchecked merge or admin bypass. Rules are enforced remotely even if they change after the
last inspection. A required merge queue uses its configured method; choose that method on the
card. A queue entry is reported as **queued**, never merged. Asynchronous acceptance is **pending**
until observed. A verified merge requires the exact PR/head and its merge commit to be read back.
GitHub's base ref and branch deletion APIs do not provide a transaction with the prior inspection;
readback can report uncertainty when remote state changes concurrently.

`github_pull_request_merge_status` reads current PR state without writing. Supply the optional
`requestId` UUID returned by an asynchronous request to also inspect its pending or failed result.
Pending, queued and uncertain requests are never automatically resubmitted. Durable audit receipts
block duplicate merges for the same repository ID, PR and head SHA, across methods and restarts.
Only a definite rejection permits another proposal right away. A reserved or uncertain receipt
permits one 15 minutes later, and only when a fresh read shows the PR still open, unqueued and on
the same head (or, for a branch deletion, the branch still there); an accepted request never does. No background status polling is enabled.

`github_pull_request_delete_branch` is a separate human-approved operation after a verified merge.
It requires the exact merged PR head SHA. Vults only deletes its unchanged head branch in the same
repository, excluding default/base branches, protected branches and branches with active rules.
It rechecks before deletion and verifies that the exact ref is absent afterwards. GitHub does not
offer an atomic compare-and-delete for refs; if that branch can receive concurrent pushes, keep it
and manage cleanup on GitHub. The merge operation never includes branch deletion. Repository
settings may independently delete branches automatically after merge.

The existing **Squash and merge** row action shares the checked service, request gate and durable
receipt. Its confirmation keeps the branch and its result distinguishes merged, queued and pending.
All Chat controls use the existing live GitHub and connector switches, per-request budget and trace.
No control changes a branch rule, updates a base branch or bypasses a protection.

Want another service? See [Adding a connector](../contributing/connectors.md).
