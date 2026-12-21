// A small robots.txt reader, so an adapter can obey the parts of a site its owners asked crawlers to leave alone.
// Follows the usual rules: the most specific matching group wins, then within a group the longest matching rule,
// and Allow beats Disallow on an equal-length tie.
// It is deliberately conservative: anything it can't parse is treated as "allowed", because robots.txt grants
// nothing — it only withholds — but a source's terms are checked separately and come first (SOURCE_STATUS.md).

export interface RobotsRules {
  /** Rules for our user-agent, longest first. */
  rules: { allow: boolean; path: string }[];
  /** Seconds the site asks crawlers to wait between requests, if it says. */
  crawlDelaySeconds: number | null;
}

export const EMPTY_ROBOTS: RobotsRules = { rules: [], crawlDelaySeconds: null };

const unescape = (p: string) => {
  try {
    return decodeURI(p);
  } catch {
    return p;
  }
};

/**
 * Reads robots.txt for one user-agent. `agent` is matched case-insensitively as a substring of the
 * User-agent lines, the way crawlers do (e.g. "AIOpportunityRadar/0.1 …" matches "User-agent: AIOpportunityRadar").
 */
export function parseRobots(text: string, agent: string): RobotsRules {
  const token = agent.toLowerCase();
  // Collect groups: a run of User-agent lines followed by that group's rules.
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[]; crawlDelay: number | null }[] = [];
  let current: (typeof groups)[number] | null = null;
  let startingGroup = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split("#")[0]!.trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || !startingGroup) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
        startingGroup = true;
      }
      current.agents.push(value.toLowerCase());
      continue;
    }
    if (!current) continue; // a rule before any User-agent line belongs to nobody
    startingGroup = false;
    if (field === "allow" || field === "disallow") {
      // "Disallow:" with an empty value means "nothing is disallowed", so it is not a rule.
      if (field === "disallow" && value === "") continue;
      if (value) current.rules.push({ allow: field === "allow", path: unescape(value) });
    } else if (field === "crawl-delay") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) current.crawlDelay = n;
    }
  }

  // Our own name beats "*"; among several matching groups, merge them (some sites split rules across groups).
  const named = groups.filter((g) => g.agents.some((a) => a !== "*" && (token.includes(a) || a.includes(token.split("/")[0]!))));
  const wildcard = groups.filter((g) => g.agents.includes("*"));
  const chosen = named.length ? named : wildcard;
  if (!chosen.length) return EMPTY_ROBOTS;

  return {
    rules: chosen.flatMap((g) => g.rules).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow)),
    crawlDelaySeconds: chosen.map((g) => g.crawlDelay).find((d) => d !== null) ?? null,
  };
}

/** True when a rule's path pattern matches, supporting robots.txt's `*` and end-anchor `$`. */
function matches(pattern: string, path: string): boolean {
  if (!pattern.includes("*") && !pattern.endsWith("$")) return path.startsWith(pattern);
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp("^" + body.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + (anchored ? "$" : ""));
  return re.test(path);
}

/** Whether robots.txt lets our agent fetch this path (path + query, e.g. "/event/foo"). */
export function isAllowed(rules: RobotsRules, pathWithQuery: string): boolean {
  const rule = rules.rules.find((r) => matches(r.path, pathWithQuery));
  return rule ? rule.allow : true;
}

/** Fetches and parses robots.txt. A site that doesn't answer is treated as having no rules. */
export async function loadRobots(
  origin: string,
  fetchImpl: typeof fetch,
  agent: string,
  opts: { timeoutMs?: number } = {},
): Promise<RobotsRules> {
  try {
    const res = await fetchImpl(`${origin.replace(/\/+$/, "")}/robots.txt`, {
      headers: { "User-Agent": agent, Accept: "text/plain" },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    });
    // 4xx means "no rules published"; 5xx means we couldn't read them, and the cautious reading of an
    // unreadable robots.txt is to carry on with the allow-list the adapter already restricts itself to.
    if (!res.ok) return EMPTY_ROBOTS;
    return parseRobots(await res.text(), agent);
  } catch {
    return EMPTY_ROBOTS;
  }
}
