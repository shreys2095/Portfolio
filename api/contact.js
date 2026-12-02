/* Vercel serverless function: POST /api/contact
   Sends the portfolio contact form to my inbox through Resend.
   Needs the RESEND_API_KEY environment variable (set in Vercel → Settings → Environment Variables).

   Until a custom domain is verified in Resend, mail must be sent from
   onboarding@resend.dev and can only be delivered to the Resend account's own email. */

const TO = process.env.CONTACT_TO || "shreyasunil926@gmail.com";
const FROM = process.env.CONTACT_FROM || "Portfolio <onboarding@resend.dev>";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim();
  const message = String(body.message || "").trim();
  const honeypot = String(body.company || "").trim();

  /* Bots fill every field, including the hidden one. Pretend success so they move on. */
  if (honeypot) return res.status(200).json({ ok: true });

  if (!name || name.length > 100) return res.status(400).json({ error: "Enter your name" });
  if (!EMAIL_RE.test(email) || email.length > 200) return res.status(400).json({ error: "Enter a valid email" });
  if (message.length < 5 || message.length > 5000) return res.status(400).json({ error: "Write a short message" });

  if (!process.env.RESEND_API_KEY) {
    console.error("RESEND_API_KEY is not set");
    return res.status(500).json({ error: "Email is not configured yet" });
  }

  const safeName = name.replace(/[\r\n]+/g, " ");

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: [TO],
        reply_to: email,
        subject: `[Portfolio] New message from ${safeName}`,
        text: `Name: ${safeName}\nEmail: ${email}\n\n${message}`,
      }),
    });

    if (!r.ok) {
      console.error("Resend error", r.status, await r.text());
      return res.status(502).json({ error: "Could not send right now" });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Resend request failed", err);
    return res.status(502).json({ error: "Could not send right now" });
  }
};

function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
