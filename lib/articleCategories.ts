export const recruitingSections = {
  football: {
    label: "FB Recruiting", slug: "fb-recruiting", path: "/recruiting/football",
    title: "College Football Recruiting",
    description: "The latest college football recruiting news, commitments, flip watch, and prospect coverage from Top Tier.",
  },
  basketball: {
    label: "CBB Recruiting", slug: "cbb-recruiting", path: "/recruiting/basketball",
    title: "College Basketball Recruiting",
    description: "The latest college basketball recruiting news, commitments, and prospect coverage from Top Tier.",
  },
} as const;

export const recruitingCategories = ["Recruiting", recruitingSections.football.label, recruitingSections.basketball.label] as const;
export const isRecruitingCategory = (category?: string | null) => recruitingCategories.some(label => label === category);

export const articleCategories = [
  "College Football", "College Basketball", "Breaking News", ...recruitingCategories,
  "Transfer Portal", "Coaching", "Other News",
] as const;
