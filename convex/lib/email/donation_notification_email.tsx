/** @jsxImportSource react */
"use node";

import { Heading, Text } from "@react-email/components";
import { render } from "@react-email/render";
import { P4G_EMAIL_COLORS, P4gEmail } from "./p4g_email";

type DonationNotificationEmailProps = {
  email: string;
  name?: string;
  frequency: "monthly" | "once";
  amount: number;
  currency: string;
  paidAt: number;
  receiptNumber: string;
  paymentReference: string;
};

export async function renderDonationNotificationEmail(args: DonationNotificationEmailProps) {
  const amount = new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: args.currency.toUpperCase(),
  }).format(args.amount / 100);
  const subject = `New Pharma4Ghana donation: ${amount}`;
  const details = [
    ["Donor", args.name ?? args.email],
    ["Email", args.email],
    ["Amount", amount],
    ["Frequency", args.frequency === "monthly" ? "Monthly" : "One-time"],
    ["Paid on", new Date(args.paidAt).toISOString()],
    ["Receipt number", args.receiptNumber],
    ["Payment reference", args.paymentReference],
  ];
  const introduction =
    "A donor has made a donation to Pharma4Ghana. Thank you for helping make this possible!";
  const html = await render(
    <P4gEmail locale="en" preview={subject}>
      <Heading style={{ color: P4G_EMAIL_COLORS.green, fontSize: "26px", lineHeight: "34px" }}>
        {subject}
      </Heading>
      <Text style={{ fontSize: "15px", lineHeight: "24px" }}>{introduction}</Text>
      {details.map(([label, value]) => (
        <Text key={label} style={{ margin: "8px 0", fontSize: "14px", lineHeight: "22px" }}>
          <strong>{label}:</strong> {value}
        </Text>
      ))}
    </P4gEmail>,
  );
  const text = `${introduction}\n\n${details.map(([label, value]) => `${label}: ${value}`).join("\n")}`;
  return { subject, html, text };
}
