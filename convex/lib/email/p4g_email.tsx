/** @jsxImportSource react */
"use node";

import {
  Body,
  Container,
  Head,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { ReactNode } from "react";
import en from "../../../messages/en.json";
import nl from "../../../messages/nl.json";
import { organization } from "../../../src/lib/organization";

export const P4G_EMAIL_SITE_URL = "https://pharma4ghana.com";
export const P4G_EMAIL_COLORS = {
  green: "#006b4f",
  paleGreen: "#edf8f3",
  ink: "#263746",
  muted: "#637381",
} as const;

type P4gEmailProps = {
  locale: "en" | "nl";
  preview: string;
  children: ReactNode;
  deliveryNote?: string;
  unsubscribeUrl?: string;
};

export function P4gEmail({
  locale,
  preview,
  children,
  deliveryNote,
  unsubscribeUrl,
}: P4gEmailProps) {
  const footerCopy = (locale === "nl" ? nl : en).footer;
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={body}>
        <Container style={container}>
          <Section style={brandBar}>
            <Img
              src={`${P4G_EMAIL_SITE_URL}${organization.logoPath}`}
              width="68"
              height="68"
              alt="Pharma4Ghana"
              style={logo}
            />
            <Text style={brandName}>Pharma4Ghana</Text>
            <Text style={tagline}>{footerCopy.tagline}</Text>
          </Section>

          <Section style={content}>{children}</Section>

          <Section style={footer}>
            <Text style={footerText}>
              <strong>{organization.name}</strong>
              <br />
              {footerCopy.address}
              <br />
              <Link href={`mailto:${organization.email}`} style={footerLink}>
                {organization.email}
              </Link>
              <br />
              {footerCopy.CoC.label}: {organization.registrationNumber} · RSIN: {organization.rsin}
              {footerCopy.RSIN.description ? (
                <>
                  <br />
                  {footerCopy.RSIN.description}
                </>
              ) : null}
            </Text>
            {deliveryNote ? <Text style={footerText}>{deliveryNote}</Text> : null}
            {unsubscribeUrl ? (
              <Text style={footerText}>
                {locale === "nl"
                  ? "Geen nieuwsbrieven meer ontvangen?"
                  : "No longer want our newsletter?"}{" "}
                <Link href={unsubscribeUrl} style={footerLink}>
                  {locale === "nl" ? "Uitschrijven" : "Unsubscribe"}
                </Link>
              </Text>
            ) : null}
            <Text style={footerText}>{footerCopy.copyright}</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const body = {
  margin: "0",
  padding: "32px 12px",
  backgroundColor: "#f3f7f5",
  color: P4G_EMAIL_COLORS.ink,
  fontFamily: "Arial, Helvetica, sans-serif",
};

const container = {
  width: "100%",
  maxWidth: "600px",
  margin: "0 auto",
  overflow: "hidden",
  border: "1px solid #dce8e3",
  borderRadius: "8px",
  backgroundColor: "#ffffff",
  boxShadow: "0 8px 24px rgba(20, 58, 46, 0.08)",
};

const brandBar = {
  padding: "30px 42px 26px",
  backgroundColor: P4G_EMAIL_COLORS.green,
  textAlign: "center" as const,
};

const logo = {
  display: "block",
  margin: "0 auto 12px",
  borderRadius: "8px",
  backgroundColor: "#ffffff",
};

const brandName = {
  margin: "0",
  color: "#ffffff",
  fontSize: "22px",
  fontWeight: "700",
  lineHeight: "28px",
};

const tagline = {
  margin: "5px 0 0",
  color: "#d9f0e7",
  fontSize: "12px",
  lineHeight: "18px",
};

const content = { padding: "38px 42px 32px" };
const footer = { padding: "20px 32px", backgroundColor: "#e5f2ec", textAlign: "center" as const };
const footerText = {
  margin: "0",
  color: P4G_EMAIL_COLORS.muted,
  fontSize: "10px",
  lineHeight: "17px",
};
const footerLink = { color: P4G_EMAIL_COLORS.green, textDecoration: "underline" };
