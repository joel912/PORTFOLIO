// Vercel serverless function: GeeksforGeeks stats (handles the new {data:{...}} response shape)
const USER = "joelhehehnre";
const H = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "application/json, */*",
  Origin: "https://www.geeksforgeeks.org",
  Referer: "https://www.geeksforgeeks.org/",
};
// walk the JSON and collect every key -> value
function flat(o, p = "", out = {}) {
  if (o && typeof o === "object")
    for (const k in o) flat(o[k], p ? p + "." + k : k, out);
  else out[p] = o;
  return out;
}
const pick = (f, re) => {
  const k = Object.keys(f).find((x) => re.test(x.split(".").pop()) && typeof f[x] !== "object" && f[x] !== null && f[x] !== "");
  return k ? f[k] : null;
};
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const u = `https://authapi.geeksforgeeks.org/api-get/user-profile-info/?handle=${USER}&article_count=false&redirect=true`;
    const profileResponse = await fetch(u, { headers: H, signal: controller.signal });
    if (!profileResponse.ok) {
      throw new Error(`GFG profile API returned HTTP ${profileResponse.status}`);
    }

    const profile = await profileResponse.json();
    const f = flat((profile && (profile.data || profile.info)) || profile);
    const solvedValue = pick(f, /^(total_problems_solved|problems_solved|total_solved)$/i);
    if (solvedValue == null) throw new Error("GFG profile response has no solved count");

    const totalProblemsSolved = Number(solvedValue);
    if (!Number.isSafeInteger(totalProblemsSolved) || totalProblemsSolved < 0) {
      throw new Error("GFG profile response has an invalid solved count");
    }

    const scoreValue = pick(f, /^(score|coding_score|overall_coding_score)$/i);
    const codingScore = scoreValue == null ? null : Number(scoreValue);
    if (codingScore !== null && (!Number.isFinite(codingScore) || codingScore < 0)) {
      throw new Error("GFG profile response has an invalid coding score");
    }

    let breakdown = null;
    try {
      const breakdownResponse = await fetch("https://practiceapi.geeksforgeeks.org/api/v1/user/problems/submissions/", {
        method: "POST",
        headers: { ...H, "Content-Type": "application/json" },
        body: JSON.stringify({ handle: USER, requestType: "", year: "", month: "" }),
        signal: controller.signal,
      });
      if (!breakdownResponse.ok) {
        throw new Error(`GFG submissions API returned HTTP ${breakdownResponse.status}`);
      }

      const submissions = await breakdownResponse.json();
      const result = submissions && submissions.result;
      if (!result || typeof result !== "object") {
        throw new Error("GFG submissions response has no result breakdown");
      }

      const count = (category) => {
        const group = result[category];
        if (group == null) return 0;
        if (typeof group !== "object") {
          throw new Error(`GFG submissions response has an invalid ${category} breakdown`);
        }
        return Object.keys(group).length;
      };
      breakdown = {
        school: count("School"),
        basic: count("Basic"),
        easy: count("Easy"),
        medium: count("Medium"),
        hard: count("Hard"),
      };
      if (!Object.values(breakdown).some((value) => value > 0)) breakdown = null;
    } catch (error) {
      console.warn("GFG submissions breakdown unavailable:", error);
    }

    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=86400");
    return res.status(200).json({ totalProblemsSolved, codingScore, breakdown });
  } catch (error) {
    console.error("GFG profile request failed:", error);
    return res.status(502).json({ error: "GFG stats are temporarily unavailable" });
  } finally {
    clearTimeout(timeout);
  }
};
