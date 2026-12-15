import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function normalizeUsername(raw: string): string {
  const trimmed = raw.trim().replace(/^@/, '');
  const urlMatch = trimmed.match(/leetcode\.com\/(?:u\/)?([^/?#]+)/i);
  return urlMatch ? urlMatch[1] : trimmed.replace(/\/+$/, '');
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawUsername = searchParams.get('username');

  if (!rawUsername) {
    return NextResponse.json({ error: 'Username is required' }, { status: 400 });
  }

  const username = normalizeUsername(rawUsername);

  try {
    // Fetch recent accepted submissions from LeetCode GraphQL (never cache)
    const response = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'Referer': 'https://leetcode.com',
        'Origin': 'https://leetcode.com',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        query: `
          query recentAcSubmissions($username: String!, $limit: Int!) {
            recentAcSubmissionList(username: $username, limit: $limit) {
              id
              title
              titleSlug
              timestamp
              lang
            }
          }
        `,
        variables: {
          username,
          limit: 20,
        },
      }),
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to fetch from LeetCode' }, { status: 502 });
    }

    const data = await response.json();
    const submissions = data?.data?.recentAcSubmissionList || [];

    // Deduplicate by titleSlug (keep the latest submission per problem)
    const seen = new Set<string>();
    const unique = submissions.filter((s: any) => {
      if (seen.has(s.titleSlug)) return false;
      seen.add(s.titleSlug);
      return true;
    });

    return NextResponse.json(
      { submissions: unique },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('LeetCode API error:', error);
    return NextResponse.json({ error: 'Failed to fetch recent submissions' }, { status: 500 });
  }
}
