// Vercel serverless function: fetches LeetCode stats server-side (no CORS issues)
const USER = "f1LmIh7Ust";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ status: "error", message: "Method not allowed" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const r = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Referer: "https://leetcode.com",
        "User-Agent": "Mozilla/5.0 (portfolio)",
      },
      body: JSON.stringify({
        query: `query($u:String!){matchedUser(username:$u){submitStatsGlobal{acSubmissionNum{difficulty count}}} allQuestionsCount{difficulty count}}`,
        variables: { u: USER },
      }),
      signal: controller.signal,
    });
    if (!r.ok) throw new Error(`LeetCode returned HTTP ${r.status}`);

    const j = await r.json();
    if (j.errors && j.errors.length) {
      throw new Error(`LeetCode GraphQL error: ${j.errors[0].message || "unknown error"}`);
    }

    const ac = j.data && j.data.matchedUser && j.data.matchedUser.submitStatsGlobal
      ? j.data.matchedUser.submitStatsGlobal.acSubmissionNum
      : null;
    const all = j.data && j.data.allQuestionsCount;
    if (!Array.isArray(ac) || !Array.isArray(all)) {
      throw new Error("LeetCode response did not contain the expected stats");
    }

    const count = (arr, difficulty) => {
      const item = arr.find((entry) => entry.difficulty === difficulty);
      if (!item || !Number.isSafeInteger(item.count) || item.count < 0) {
        throw new Error(`LeetCode returned an invalid ${difficulty} count`);
      }
      return item.count;
    };

    const stats = {
      status: "success",
      totalSolved: count(ac, "All"),
      easySolved: count(ac, "Easy"),
      mediumSolved: count(ac, "Medium"),
      hardSolved: count(ac, "Hard"),
      totalEasy: count(all, "Easy"),
      totalMedium: count(all, "Medium"),
      totalHard: count(all, "Hard"),
    };

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(stats);
  } catch (error) {
    console.error("LeetCode stats request failed:", error);
    return res.status(502).json({
      status: "error",
      message: "LeetCode stats are temporarily unavailable",
    });
  } finally {
    clearTimeout(timeout);
  }
};
