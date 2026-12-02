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
  const sentAt = new Date().toLocaleString("en-US", {
    timeZone: "America/Phoenix",
    dateStyle: "medium",
    timeStyle: "short",
  });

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
        text: `Name: ${safeName}\nEmail: ${email}\nSent: ${sentAt} (Arizona)\n\n${message}`,
        html: emailHtml({ name: safeName, email, message, sentAt }),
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

/* Visitor input is escaped before it goes into the HTML, so nothing they type can change the email's markup. */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/* Email clients ignore <style> blocks and modern CSS, so this uses tables and inline styles. */
function emailHtml({ name, email, message, sentAt }) {
  /* The Reply button opens a pre-filled draft: a professional, role-neutral subject, a greeting, and their message quoted. */
  const firstName = name.split(" ")[0];
  const quoted = (message.length > 500 ? message.slice(0, 500) + "…" : message).replace(/^/gm, "> ");
  const replySubject = "Following up on your message – Shreya Sunil";
  const replyBody = `Hi ${firstName},\n\nThanks for reaching out through my portfolio.\n\n\n\nBest,\nShreya Sunil\nhttps://shreya-sunil.vercel.app\n\nOn ${sentAt}, ${name} wrote:\n${quoted}`;
  const enc = (s) => encodeURIComponent(s).replace(/'/g, "%27");
  const reply = `mailto:${esc(email)}?subject=${enc(replySubject)}&amp;body=${enc(replyBody)}`;
  const row = (label, value) => `
          <tr>
            <td style="padding:6px 0;width:80px;font:600 11px/1.4 Menlo,Consolas,monospace;letter-spacing:.08em;color:#7a2036;text-transform:uppercase;vertical-align:top">${label}</td>
            <td style="padding:6px 0;font:15px/1.5 Arial,Helvetica,sans-serif;color:#2e2430">${value}</td>
          </tr>`;

  return `<!doctype html>
<html><body style="margin:0;padding:24px 12px;background:#fbf3ea">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #ead7cf;border-radius:14px;overflow:hidden">
    <tr>
      <td style="background:#7a2036;padding:16px 24px;font:600 12px/1.4 Menlo,Consolas,monospace;letter-spacing:.12em;color:#fbf3ea">
        &#9992;&nbsp; NEW MESSAGE &middot; <a href="https://shreya-sunil.vercel.app" style="color:#fbf3ea;text-decoration:none">SHREYA-SUNIL.VERCEL.APP</a>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px 4px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${row("From", esc(name))}${row(
          "Email",
          `<a href="mailto:${esc(email)}" style="color:#7a2036">${esc(email)}</a>`
        )}${row("Sent", `${esc(sentAt)} (Arizona)`)}
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 24px">
        <div style="background:#fbf3ea;border-left:3px solid #7a2036;border-radius:6px;padding:14px 16px;font:15px/1.6 Georgia,serif;color:#2e2430">${esc(message).replace(/\r?\n/g, "<br>")}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:8px 24px 24px">
        <a href="${reply}" style="display:inline-block;background:#7a2036;color:#fbf3ea;text-decoration:none;font:600 14px/1 Arial,Helvetica,sans-serif;padding:12px 20px;border-radius:9px">Reply to ${esc(name)}</a>
      </td>
    </tr>
  </table>
</body></html>`;
}

function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
