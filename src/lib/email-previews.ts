import { renderDonationNotificationEmail } from "../../convex/lib/email/donation_notification_email";
import { renderDonationReceiptEmail } from "../../convex/lib/email/donation_receipt_email";
import { renderNewsletterWelcomeEmail } from "../../convex/lib/email/newsletter_welcome_email";
import { renderNewsletterEmail } from "@/emails/newsletter";

export const emailPreviewTemplates = [
  { id: "newsletter-welcome", label: "Newsletter welcome" },
  { id: "newsletter", label: "Newsletter" },
  { id: "donation-once", label: "One-time donation receipt" },
  { id: "donation-monthly", label: "Monthly donation receipt" },
  { id: "donation-notification", label: "Sponsor donation notification (English)" },
] as const;

export type EmailPreviewTemplate = (typeof emailPreviewTemplates)[number]["id"];

export async function renderEmailPreview(template: EmailPreviewTemplate, locale: "en" | "nl") {
  const sample = {
    locale,
    donorName: "Alex Example",
    email: "alex@example.com",
    amount: 2500,
    currency: "eur",
    paidAt: Date.UTC(2026, 11, 29, 12),
    receiptNumber: "P4G-2026-EX-SAMPLE",
    paymentReference: "pi_sample_preview",
  };
  const dutch = locale === "nl";

  switch (template) {
    case "newsletter-welcome":
      return {
        subject: dutch
          ? "Welkom bij de Pharma4Ghana-nieuwsbrief"
          : "Welcome to the Pharma4Ghana newsletter",
        ...(await renderNewsletterWelcomeEmail({
          locale,
          name: sample.donorName,
          unsubscribeUrl: "https://pharma4ghana.com/api/newsletter/unsubscribe?token=preview",
        })),
      };
    case "newsletter": {
      const title = dutch ? "Nieuws van Pharma4Ghana" : "News from Pharma4Ghana";
      return renderNewsletterEmail({
        locale,
        markdown: `---\ntitle: ${title}\nsubject: ${title}\npreviewText: ${title}\n---\n\n# ${title}\n\n${
          dutch
            ? "Dankzij uw betrokkenheid kunnen studenten in Ghana hun farmaceutische opleiding voortzetten. In deze nieuwsbrief delen we hun verhalen en het laatste nieuws over onze projecten."
            : "Your support helps students in Ghana continue their pharmacy education. In this newsletter, we share their stories and the latest news from our projects."
        }`,
      });
    }
    case "donation-once":
    case "donation-monthly":
      return {
        subject: dutch ? "Uw donatiebewijs van Pharma4Ghana" : "Your Pharma4Ghana donation receipt",
        html: await renderDonationReceiptEmail({
          ...sample,
          receiptNumber:
            template === "donation-monthly" ? "P4G-2026-MD-SAMPLE" : sample.receiptNumber,
          frequency: template === "donation-monthly" ? "monthly" : "once",
        }),
      };
    case "donation-notification":
      return renderDonationNotificationEmail({
        ...sample,
        name: sample.donorName,
        frequency: "once",
      });
  }
}
