import { BookingRecord } from './supabase';


const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch] || ch));

export const sendBookingNotificationEmails = async (
  booking: BookingRecord
) => {
  // =========================================================
  // STUDIO NOTIFICATION EMAIL
  // =========================================================

  const studioHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #090909; color: #F8F8F8; margin: 0; padding: 20px; }
          .card { background-color: #141414; border: 1px solid #FF7A00; border-radius: 12px; padding: 24px; max-width: 600px; margin: 0 auto; }
          .header { border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 16px; margin-bottom: 20px; }
          .brand { color: #FF7A00; font-size: 24px; font-weight: bold; }
          .title { font-size: 20px; font-weight: 600; color: #FFFFFF; margin-top: 8px; }
          .badge { background: rgba(255,122,0,0.15); color: #FF7A00; padding: 4px 12px; border-radius: 999px; font-size: 14px; display: inline-block; }
          .field-row { margin-bottom: 12px; display: flex; flex-wrap: wrap; }
          .label { font-weight: bold; color: #A1A1A1; width: 180px; }
          .value { color: #F8F8F8; flex: 1; }
          .description-box { background: #090909; padding: 16px; border-radius: 8px; border-left: 3px solid #FF7A00; margin-top: 12px; font-size: 14px; white-space: pre-wrap; }
          .footer { margin-top: 24px; font-size: 12px; color: #737373; text-align: center; }
        </style>
      </head>

      <body>
        <div class="card">

          <div class="header">
            <div class="brand">YourStop Studio</div>
            <div class="title">🚨 New Project Booking Received</div>

            <p>
              <span class="badge">
                ID: ${escapeHtml(booking.booking_id)}
              </span>
            </p>
          </div>

          <div class="field-row">
            <span class="label">Customer Name:</span>
            <span class="value">
              <strong>${escapeHtml(booking.customer_name)}</strong>
            </span>
          </div>

          <div class="field-row">
            <span class="label">Business / Org:</span>
            <span class="value">
              ${escapeHtml(booking.business_name || 'N/A')}
            </span>
          </div>

          <div class="field-row">
            <span class="label">Email:</span>

            <span class="value">
              <a
                href="mailto:${escapeHtml(booking.email)}"
                style="color: #FF7A00;"
              >
                ${escapeHtml(booking.email)}
              </a>
            </span>
          </div>

          <div class="field-row">
            <span class="label">Phone:</span>
            <span class="value">${escapeHtml(booking.phone)}</span>
          </div>

          <div class="field-row">
            <span class="label">WhatsApp:</span>
            <span class="value">
              ${escapeHtml(booking.whatsapp || 'N/A')}
            </span>
          </div>

          <div class="field-row">
            <span class="label">Instagram:</span>
            <span class="value">
              ${escapeHtml(booking.instagram_handle || 'N/A')}
            </span>
          </div>

          <div class="field-row">
            <span class="label">Selected Service:</span>
            <span class="value">
              <strong>${escapeHtml(booking.selected_service)}</strong>
            </span>
          </div>

          <div class="field-row">
            <span class="label">Budget:</span>
            <span class="value">${escapeHtml(booking.budget)}</span>
          </div>

          <div class="field-row">
            <span class="label">Target Deadline:</span>
            <span class="value">${escapeHtml(booking.deadline)}</span>
          </div>

          <div class="field-row">
            <span class="label">Preferred Channel:</span>
            <span class="value">
              ${escapeHtml(booking.preferred_communication)}
            </span>
          </div>

          ${
            booking.reference_file_name
              ? `
                <div class="field-row">
                  <span class="label">Attached File:</span>
                  <span class="value">
                    ${escapeHtml(booking.reference_file_name)}
                  </span>
                </div>
              `
              : ''
          }

          <div style="margin-top: 16px;">
            <span class="label">Project Description:</span>

            <div class="description-box">
              ${escapeHtml(booking.project_description)}
            </div>
          </div>

          <div class="footer">
            Received at
            ${new Date(booking.created_at).toLocaleString()}
            • YourStop Studio Notification Engine
          </div>

        </div>
      </body>
    </html>
  `;

  // =========================================================
  // CUSTOMER CONFIRMATION EMAIL
  // =========================================================

  const customerHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">

        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #090909; color: #F8F8F8; margin: 0; padding: 20px; }

          .card {
            background-color: #141414;
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 12px;
            padding: 32px;
            max-width: 600px;
            margin: 0 auto;
            text-align: left;
          }

          .logo {
            font-size: 24px;
            font-weight: bold;
            color: #FF7A00;
            letter-spacing: -0.5px;
          }

          .motto {
            color: #A1A1A1;
            font-size: 13px;
            margin-top: 2px;
          }

          h2 {
            color: #FFFFFF;
            font-size: 22px;
            margin-top: 24px;
          }

          p {
            color: #D4D4D4;
            line-height: 1.6;
            font-size: 15px;
          }

          li {
            color: #D4D4D4;
            line-height: 1.7;
            font-size: 15px;
          }

          .highlight-box {
            background: rgba(255,122,0,0.1);
            border: 1px solid rgba(255,122,0,0.3);
            padding: 16px 20px;
            border-radius: 8px;
            margin: 20px 0;
          }

          .booking-code {
            font-size: 20px;
            font-weight: bold;
            color: #FF7A00;
            font-family: monospace;
            letter-spacing: 1px;
          }

          .cta-btn {
            display: inline-block;
            background-color: #FF7A00;
            color: #FFFFFF;
            font-weight: bold;
            padding: 12px 24px;
            border-radius: 8px;
            text-decoration: none;
            margin-top: 16px;
          }

          .footer {
            margin-top: 32px;
            border-top: 1px solid rgba(255,255,255,0.08);
            padding-top: 16px;
            font-size: 13px;
            color: #737373;
            text-align: center;
          }
        </style>
      </head>

      <body>

        <div class="card">

          <div class="logo">
            YourStop Studio
          </div>

          <div class="motto">
            We Write • We Design • We Build.
          </div>

          <h2>
            Thank you, ${escapeHtml(booking.customer_name)}!
          </h2>

          <p>
            We’ve received your project booking request for
            <strong>${escapeHtml(booking.selected_service)}</strong>.
            Our team is currently reviewing your details and requirements.
          </p>

          <div class="highlight-box">

            <div
              style="
                font-size: 12px;
                color: #A1A1A1;
                text-transform: uppercase;
              "
            >
              Your Booking Reference ID
            </div>

            <div class="booking-code">
              ${escapeHtml(booking.booking_id)}
            </div>

          </div>

          <p>
            <strong>Next Steps:</strong>
          </p>

          <ul>
            <li>
              Our creative & tech leads will analyze your project
              description and scope.
            </li>

            <li>
              We will get in touch via
              <strong>${escapeHtml(booking.preferred_communication)}</strong>
              within 12–24 business hours to discuss timeline and proposal.
            </li>
          </ul>

          <p>
            If you have any immediate updates or extra references,
            feel free to reply directly to this email or chat with
            us on WhatsApp.
          </p>

          <a
            href="https://wa.me/917995481098?text=Hi%20YourStop%20Studio,%20I'm%20following%20up%20on%20my%20booking%20${escapeHtml(booking.booking_id)}"
            class="cta-btn"
          >
            Chat on WhatsApp
          </a>

          <div class="footer">

            YourStop Studio • Transforming Ideas Into Powerful Digital Experiences

            <br>

            Email:
            <a
              href="mailto:yourstopstudio@gmail.com"
              style="color: #A1A1A1;"
            >
              yourstopstudio@gmail.com
            </a>

            |

            Instagram: @yourstop.studio

          </div>

        </div>

      </body>
    </html>
  `;

  const send = async (to: string, subject: string, body: string, html: string) => {
    try {
      const url = process.env.MAIL_API_URL;
      const secret = process.env.MAIL_API_SECRET;
      if (!url || !secret) return false;
      const endpoint = new URL(url);
      if (endpoint.origin !== 'https://script.google.com' || !/^\/macros\/s\/[\w-]+\/exec$/.test(endpoint.pathname)) return false;
      const response = await fetch(endpoint.toString(), {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({secret,to,subject,body,html}),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json() as {success?: boolean};
      return response.ok && result.success === true;
    } catch { return false; }
  };
  const [studio, customer] = await Promise.all([
    send('yourstopstudio@gmail.com', 'New booking | '+booking.booking_id,
      'A new booking has been received. Reference: '+booking.booking_id+'. Review it in https://yourstopstudio.netlify.app/admin', studioHtml),
    send(booking.email, 'YourStop Studio - Booking confirmation | '+booking.booking_id,
      'Thank you for your booking. Reference: '+booking.booking_id+'. Our team will review your request and contact you.', customerHtml),
  ]);
  console.info('[Booking mail]', {studioAccepted:studio, customerAccepted:customer});
  return {success:studio && customer};
};
