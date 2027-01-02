# BuildWise

Project management for small startups that connects engineers and product managers. Work status comes straight from GitHub, and product feedback goes back to where engineers already work.

## How it works

1. A product manager adds a feature, which gets a number such as `F-12`.
2. Engineers mention that number in a branch name, commit message or pull request title.
3. The feature moves across the board on its own: **To do → In progress → In review → Done**.
4. Comments and change requests are posted to a GitHub issue, and replies appear in BuildWise.

## Features

- Sign in with GitHub, Google or an email link
- Light and dark themes
- Team management: change roles, remove members, cancel invites, disconnect repositories
- Work types (feature, bug, task), story points, subtasks and dependencies
- Search and filters on the board
- Sprints, burndown, velocity and other reports
- Home dashboard: activity calendar, language footprint, pinned repositories and quick search (Ctrl+K)
- Profile page with GitHub account connection, so comments are posted under your own name
- Unread badges, email alerts and invitation emails
- Idea inbox with voting and impact/effort scoring; one click turns an idea into a work item
- Releases with a changelog, a Now / Next / Later roadmap and an optional read-only public link
- Drag-and-drop backlog, labels and saved board views
- Command menu (Ctrl+K) to jump anywhere or create work
- @mentions, watching, change history and file attachments on work items
- Spec pages that work items link to
- Optional two-way sync between work items and GitHub issues
- CI check and pull request review status on the board and pull requests
- Milestones with progress, shown on the timeline
- Timeline of each repository's features, with start and due dates
- Organizations with team invites and roles: Admin, PM, Engineer, Viewer
- Public and private repositories through a GitHub App, each with its own board
- Import of recent commits and pull requests when a repository is connected
- Live updates from GitHub webhooks
- Feature board with priority, owner, due date, and overdue and inactivity flags
- Discussion on each feature, with **Request changes** and **Mark as done**
- Updates feed, recent activity and a commit calendar

## Tech stack

- Next.js and TypeScript
- Supabase (Postgres, authentication, row level security)
- GitHub App (OAuth, webhooks, issues)

## Roadmap

- [ ] Windows desktop app
