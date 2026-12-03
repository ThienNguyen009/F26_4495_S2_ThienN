// Console tabs, in header order. `also` lists sub-pages that keep the tab highlighted;
// an entry ending in '/' matches every path under it. `hint` is the tab's hover tooltip.
export const NAV: { to: string; label: string; hint: string; also?: string[] }[] = [
  {
    to: '/',
    label: 'Cohort intake',
    hint: 'Bring in patients: score one by hand, upload a CSV, or load the demo cohort',
    also: ['/score'],
  },
  {
    to: '/queue',
    label: 'Discharge queue',
    hint: "Today's discharges, highest risk first. Accept or override actions and export the worklist",
  },
  {
    to: '/patients',
    label: 'Patients',
    hint: 'Search every saved patient and open one to see why they were flagged',
    also: ['/patient/'],
  },
  {
    to: '/threshold',
    label: 'Threshold & cost',
    hint: 'Pick the alert threshold by weighing patients caught against follow-up cost',
  },
]
