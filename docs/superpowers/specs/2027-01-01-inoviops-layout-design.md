# InoviOps layout for SF Dev Console

Approved 1 January 2027: "implement the UI/UX of inoviops dev branch on the sf-dev-console".
Source: InoviOps `origin/dev`, `apps/web`. Colours, font and buttons already came from there; this brings the layout.

- Frame: collapsible sidebar (state kept), quiet group labels, navigation search moves to Ctrl K (and "/"), two-line org switcher.
- Every page: one title and description, page actions at the top right, no card heading that repeats the title.
- Lists: a bare table card with sortable columns, status badges with icons, outlined Production/Sandbox badges.
- Org pairs: `source → target`, with "Source (read only)" and "Target (would change on deployment)".
- Overview: recent work on the left, the org and shortcuts on the right.

Kept: every feature, the dark theme, the name SF Dev Console. Not brought over: InoviOps logo, sign-in, workspaces, sample data.
