const COUNTER_NAME = "portfolio-page-visits";
const COUNTER_API = "https://api.counterapi.dev/v2";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const workspace = process.env.COUNTERAPI_WORKSPACE;
  const token = process.env.COUNTERAPI_TOKEN;
  if (!workspace || !token) {
    return res.status(503).json({ error: "CounterAPI is not configured" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let upstream;
  try {
    const url = `${COUNTER_API}/${encodeURIComponent(workspace)}/${COUNTER_NAME}/up`;
    upstream = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
  } catch (error) {
    console.error("CounterAPI request failed:", error);
    return res.status(502).json({ error: "CounterAPI request failed" });
  } finally {
    clearTimeout(timeout);
  }

  if (!upstream.ok) {
    return res.status(upstream.status === 429 ? 503 : 502).json({
      error: `CounterAPI returned ${upstream.status}`,
    });
  }

  let data;
  try {
    data = await upstream.json();
  } catch (error) {
    console.error("Invalid CounterAPI response:", error);
    return res.status(502).json({ error: "Invalid CounterAPI response" });
  }

  const visits = Number(data.value);
  if (!Number.isSafeInteger(visits) || visits < 0) {
    return res.status(502).json({ error: "Invalid CounterAPI count" });
  }

  return res.status(200).json({ visits });
};
