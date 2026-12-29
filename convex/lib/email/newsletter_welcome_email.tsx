/** @jsxImportSource react */
"use node";

import { Button, Heading, Section, Text } from "@react-email/components";
import { render } from "@react-email/render";
import { P4G_EMAIL_COLORS, P4G_EMAIL_SITE_URL, P4gEmail } from "./p4g_email";

type NewsletterWelcomeEmailProps = {
  locale: "en" | "nl";
  name?: string;
  unsubscribeUrl: string;
};

function NewsletterWelcomeEmail({ locale, name, unsubscribeUrl }: NewsletterWelcomeEmailProps) {
  const dutch = locale === "nl";
  const firstName = name?.trim().split(/\s+/)[0];
  const greeting = dutch
    ? `Welkom${firstName ? ` ${firstName}` : ""} bij Pharma4Ghana!`
    : `Welcome${firstName ? ` ${firstName}` : ""} to Pharma4Ghana!`;

  return (
    <P4gEmail
      locale={locale}
      preview={
        dutch
          ? "Fijn dat u betrokken bent bij onze studenten in Ghana."
          : "Thank you for supporting our students in Ghana."
      }
      deliveryNote={
        dutch
          ? "U ontvangt deze e-mail omdat u bent ingeschreven voor onze nieuwsbrief."
          : "You received this email because you subscribed to our newsletter."
      }
      unsubscribeUrl={unsubscribeUrl}
    >
      <Heading style={heading}>{greeting}</Heading>
      <Text style={paragraph}>
        {dutch
          ? "Hartelijk dank voor uw interesse in Pharma4Ghana. Samen maken we farmaceutisch onderwijs toegankelijker voor studenten in Ghana. Fijn dat u deel uitmaakt van onze gemeenschap!"
          : "Thank you for your interest in Pharma4Ghana. Together, we help make pharmacy education more accessible to students in Ghana. We are glad to have you in our community!"}
      </Text>
      <Text style={paragraph}>
        {dutch
          ? "Een paar keer per jaar ontvangt u een nieuwsbrief met verhalen van studenten, nieuws over onze projecten en de resultaten die we samen mogelijk maken."
          : "A few times a year, we will share student stories, project updates and the progress we are making together."}
      </Text>
      <Section style={buttonSection}>
        <Button href={`${P4G_EMAIL_SITE_URL}/${locale}/messages`} style={button}>
          {dutch ? "Lees onze verhalen" : "Read our stories"}
        </Button>
      </Section>
      <Text style={paragraph}>
        {dutch ? "Met hartelijke groet," : "With gratitude,"}
        <br />
        <strong>{dutch ? "Het team van Pharma4Ghana" : "The Pharma4Ghana team"}</strong>
      </Text>
    </P4gEmail>
  );
}

export async function renderNewsletterWelcomeEmail(props: NewsletterWelcomeEmailProps) {
  const email = <NewsletterWelcomeEmail {...props} />;
  const [html, text] = await Promise.all([render(email), render(email, { plainText: true })]);
  return { html, text };
}

const heading = {
  margin: "0 0 24px",
  color: P4G_EMAIL_COLORS.ink,
  fontSize: "28px",
  lineHeight: "35px",
};
const paragraph = {
  margin: "0 0 18px",
  color: "#405462",
  fontSize: "15px",
  lineHeight: "24px",
};
const buttonSection = { padding: "8px 0 26px", textAlign: "center" as const };
const button = {
  display: "inline-block",
  padding: "13px 22px",
  borderRadius: "4px",
  backgroundColor: P4G_EMAIL_COLORS.green,
  color: "#ffffff",
  fontSize: "14px",
  fontWeight: "700",
  textDecoration: "none",
};
