const BEST_KEY = "focus-lab-best";
const WAITLIST_KEY = "focus-lab-waitlist";

export function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) || "null");
  } catch {
    return null;
  }
}

export function saveBest(record) {
  if (!record?.score) return loadBest();
  const prev = loadBest();
  if (!prev || record.score > prev.score) {
    localStorage.setItem(BEST_KEY, JSON.stringify(record));
    return record;
  }
  return prev;
}

export function loadWaitlist() {
  try {
    return JSON.parse(localStorage.getItem(WAITLIST_KEY) || "[]");
  } catch {
    return [];
  }
}

export function joinWaitlist(entry) {
  const list = loadWaitlist();
  const email = entry.email.trim().toLowerCase();
  const existing = list.find((item) => item.email === email);
  if (existing) {
    existing.at = entry.at;
    existing.score = entry.score;
    existing.streak = entry.streak;
    localStorage.setItem(WAITLIST_KEY, JSON.stringify(list));
    return { already: true, list };
  }
  list.push({ ...entry, email });
  localStorage.setItem(WAITLIST_KEY, JSON.stringify(list));
  return { already: false, list };
}
