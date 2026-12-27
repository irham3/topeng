/** The tools and the refused moves used to be sections of the landing page. Links to them still work. */
const MOVED: Record<string, string> = {
  "#prove": "/app#prove",
  "#check": "/app#check",
  "#launch": "/app#launch",
  "#keybox": "/app#keys",
  "#break": "/docs#refused",
};

export const movedTo = (hash: string): string | undefined => MOVED[hash];
