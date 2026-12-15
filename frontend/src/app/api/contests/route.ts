import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/contests
 * Fetches upcoming contests from ALL coding platforms via multiple APIs.
 * Primary: Kontests.net | Fallback: Codeforces API + Clist
 */

interface UnifiedContest {
  platform: string;
  title: string;
  startTime: number;
  endTime: number;
  duration: number;
  url: string;
  status: "upcoming" | "ongoing";
}

// Map Kontests.net site names to our platform names
const SITE_MAP: Record<string, string> = {
  "CodeForces": "Codeforces",
  "CodeForces::Gym": "Codeforces Gym",
  "CodeChef": "CodeChef",
  "LeetCode": "LeetCode",
  "HackerRank": "HackerRank",
  "HackerEarth": "HackerEarth",
  "AtCoder": "AtCoder",
  "TopCoder": "TopCoder",
  "Kick Start": "Google",
};

export const dynamic = "force-dynamic";

const CONTEST_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedContestsPayload: { contests: UnifiedContest[]; source: string } | null = null;
let cacheExpiresAt = 0;
let inFlightContests: Promise<{ contests: UnifiedContest[]; source: string }> | null = null;

export async function GET(_request: NextRequest) {
  try {
    if (cachedContestsPayload && Date.now() < cacheExpiresAt) {
      return NextResponse.json(cachedContestsPayload);
    }

    if (!inFlightContests) {
      inFlightContests = loadContests().finally(() => {
        inFlightContests = null;
      });
    }

    const payload = await inFlightContests;
    cachedContestsPayload = payload;
    cacheExpiresAt = Date.now() + CONTEST_CACHE_TTL_MS;
    return NextResponse.json(payload);
  } catch (error) {
    console.error("Failed to fetch contests:", error);
    if (cachedContestsPayload) {
      return NextResponse.json(cachedContestsPayload);
    }
    return NextResponse.json(
      { contests: [], error: "Failed to fetch contest data" },
      { status: 500 }
    );
  }
}

async function loadContests(): Promise<{ contests: UnifiedContest[]; source: string }> {
  // Run Kontests (short 2.5s timeout) and direct platform APIs in parallel
  const [kontestsRes, fallbackRes] = await Promise.allSettled([
    fetchFromKontests(),
    fetchFallbackContests(),
  ]);

  const fallbackData = fallbackRes.status === "fulfilled" ? fallbackRes.value : [];
  if (fallbackData.length > 0) {
    return { contests: fallbackData, source: "direct" };
  }

  const kontestsData = kontestsRes.status === "fulfilled" ? kontestsRes.value : [];
  return { contests: kontestsData, source: "kontests.net" };
}

async function fetchFromKontests(): Promise<UnifiedContest[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);

  try {
    const res = await fetch("https://kontests.net/api/v1/all", {
      signal: controller.signal,
      cache: "no-store",
    });

    clearTimeout(timeout);

    if (!res.ok) return [];

    const data = await res.json();
    const now = Date.now();

    return data
      .filter((c: any) => {
        const end = new Date(c.end_time).getTime();
        return end > now;
      })
      .map((c: any) => {
        const startTime = new Date(c.start_time).getTime();
        const endTime = new Date(c.end_time).getTime();

        return {
          platform: SITE_MAP[c.site] || c.site,
          title: c.name,
          startTime: Math.floor(startTime / 1000),
          endTime: Math.floor(endTime / 1000),
          duration: parseInt(c.duration) || Math.floor((endTime - startTime) / 1000),
          url: c.url,
          status: (now >= startTime && now < endTime ? "ongoing" : "upcoming") as "upcoming" | "ongoing",
        };
      })
      .sort((a: UnifiedContest, b: UnifiedContest) => a.startTime - b.startTime);
  } catch {
    clearTimeout(timeout);
    return [];
  }
}

async function fetchFallbackContests(): Promise<UnifiedContest[]> {
  const now = Date.now();

  const fetchCodeforces = async (): Promise<UnifiedContest[]> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch("https://codeforces.com/api/contest.list?gym=false", {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) return [];
      const data = await res.json();
      if (data.status !== "OK") return [];
      return data.result
        .filter((c: any) => c.phase === "BEFORE" || c.phase === "CODING")
        .slice(0, 15)
        .map((c: any) => ({
          platform: "Codeforces",
          title: c.name,
          startTime: c.startTimeSeconds,
          endTime: c.startTimeSeconds + c.durationSeconds,
          duration: c.durationSeconds,
          url: `https://codeforces.com/contest/${c.id}`,
          status: (c.phase === "CODING" ? "ongoing" : "upcoming") as "upcoming" | "ongoing",
        }));
    } catch (e) {
      console.error("Codeforces contest fallback failed:", e);
      return [];
    } finally {
      clearTimeout(timeout);
    }
  };

  const fetchLeetCode = async (): Promise<UnifiedContest[]> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const query = `{ upcomingContests { title startTime duration titleSlug } }`;
      const res = await fetch("https://leetcode.com/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
        body: JSON.stringify({ query }),
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const data = await res.json();
      const upcoming = data?.data?.upcomingContests || [];
      return upcoming.slice(0, 10).map((c: any) => {
        const startMs = c.startTime * 1000;
        return {
          platform: "LeetCode",
          title: c.title,
          startTime: c.startTime,
          endTime: c.startTime + c.duration,
          duration: c.duration,
          url: `https://leetcode.com/contest/${c.titleSlug}/`,
          status: (now >= startMs && now < (c.startTime + c.duration) * 1000 ? "ongoing" : "upcoming") as "upcoming" | "ongoing",
        };
      });
    } catch (e) {
      console.error("LeetCode contest fallback failed:", e);
      return [];
    } finally {
      clearTimeout(timeout);
    }
  };

  const fetchCodeChef = async (): Promise<UnifiedContest[]> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch("https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all", {
        signal: controller.signal,
        headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
        cache: "no-store",
      });
      if (!res.ok) return [];
      const data = await res.json();
      const items: UnifiedContest[] = [];
      for (const c of (data?.present_contests || [])) {
        const start = new Date(c.contest_start_date_iso || c.contest_start_date).getTime();
        const end = new Date(c.contest_end_date_iso || c.contest_end_date).getTime();
        items.push({
          platform: "CodeChef",
          title: c.contest_name,
          startTime: Math.floor(start / 1000),
          endTime: Math.floor(end / 1000),
          duration: Math.floor((end - start) / 1000),
          url: `https://www.codechef.com/${c.contest_code}`,
          status: "ongoing",
        });
      }
      for (const c of (data?.future_contests || []).slice(0, 10)) {
        const start = new Date(c.contest_start_date_iso || c.contest_start_date).getTime();
        const end = new Date(c.contest_end_date_iso || c.contest_end_date).getTime();
        items.push({
          platform: "CodeChef",
          title: c.contest_name,
          startTime: Math.floor(start / 1000),
          endTime: Math.floor(end / 1000),
          duration: Math.floor((end - start) / 1000),
          url: `https://www.codechef.com/${c.contest_code}`,
          status: "upcoming",
        });
      }
      return items;
    } catch (e) {
      console.error("CodeChef contest fallback failed:", e);
      return [];
    } finally {
      clearTimeout(timeout);
    }
  };

  const results = await Promise.allSettled([fetchCodeforces(), fetchLeetCode(), fetchCodeChef()]);
  const contests = results.flatMap(r => (r.status === "fulfilled" ? r.value : []));
  return contests.sort((a, b) => a.startTime - b.startTime);
}
