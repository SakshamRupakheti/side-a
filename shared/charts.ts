export const regions = {
  us: "United States",
  gb: "United Kingdom",
  in: "India",
  np: "Nepal",
} as const;
export type Region = keyof typeof regions;
export interface ChartShow {
  rank: number;
  title: string;
  creator: string;
  genre: string;
  artwork: string;
  url: string;
}
export interface Chart {
  snapshot?: boolean;
  updated: string | null;
  shows: ChartShow[];
}
