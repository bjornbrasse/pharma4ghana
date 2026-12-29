import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import Image from "next/image";
import { getStripeConfig } from "@/lib/stripe";

interface FooterProps {
  locale: string;
}

export default async function Footer({ locale }: FooterProps) {
  const t = await getTranslations({ locale, namespace: "footer" });
  const nav = await getTranslations({ locale, namespace: "nav" });
  const portalUrl = getStripeConfig().customerPortalUrl;

  return (
    <footer className="bg-ghana-green text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Brand */}
          <div className="space-y-4">
            <div className="size-16 relative flex items-center">
              <Image
                src="/images/logo.png"
                alt="Pharma4Ghana"
                width={180}
                height={198}
                className="h-18 absolute top-0 w-auto object-contain brightness-0 invert"
              />
              <Image
                src="/images/logo.png"
                alt="Pharma4Ghana"
                width={180}
                height={198}
                className="h-14 absolute top-2 left-1 w-auto object-contain"
              />
            </div>
            <p className="text-green-100 text-sm leading-relaxed max-w-xs">{t("tagline")}</p>
            {/* Social links (placeholder) */}
            <div>
              <p className="text-xs font-semibold text-green-200 uppercase tracking-wide mb-2">
                {t("followUs")}
              </p>
              <div className="flex gap-3">
                <a
                  href="https://www.linkedin.com/company/pharma4ghana"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-8 h-8 rounded-full bg-ghana-green-light flex items-center justify-center hover:bg-white hover:text-ghana-green transition-colors"
                  aria-label="LinkedIn"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <title>linkedin-link</title>
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                  </svg>
                </a>
                <a
                  href="https://instagram.com/pharma4ghana"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-8 h-8 rounded-full bg-ghana-green-light flex items-center justify-center hover:bg-white hover:text-ghana-green transition-colors"
                  aria-label="Instagram"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <title>instagram-link</title>
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
                  </svg>
                </a>
              </div>
            </div>
          </div>

          {/* Quick links */}
          <div>
            <h3 className="text-sm font-semibold text-green-200 uppercase tracking-wide mb-4">
              {t("quickLinks")}
            </h3>
            <ul className="space-y-2">
              {(
                [
                  { href: "/", label: nav("home") },
                  { href: "/ghana", label: nav("ghana") },
                  { href: "/about", label: nav("about") },
                  { href: "/activities", label: nav("activities") },
                  { href: "/messages", label: nav("messages") },
                  { href: "/contact", label: nav("contact") },
                ] as { href: string; label: string }[]
              ).map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-green-100 text-sm hover:text-ghana-gold transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="text-sm font-semibold text-green-200 uppercase tracking-wide mb-4">
              {t("contactUs")}
            </h3>
            <ul className="space-y-3 text-sm text-green-100">
              <li className="flex gap-2">
                <svg
                  className="w-4 h-4 mt-0.5 shrink-0 text-ghana-gold"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                  />
                </svg>
                <a
                  href="mailto:contact@pharma4ghana.com"
                  className="hover:text-ghana-gold transition-colors"
                >
                  {t("emailAddress")}
                </a>
              </li>
              {/* <li className="flex gap-2">
                <svg
                  className="w-4 h-4 mt-0.5 shrink-0 text-ghana-gold"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                  />
                </svg>
                <span>{t("phoneNumber")}</span>
              </li> */}
              <li className="flex gap-2">
                <svg
                  className="w-4 h-4 mt-0.5 shrink-0 text-ghana-gold"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
                <span>{t("address")}</span>
              </li>
            </ul>
            <div className="mt-8 grid grid-cols-[max-content_1fr] gap-x-2 gap-y-1">
              <span className="text-ghana-gold">{t("CoC.label")}:</span>
              <span>{t("CoC.number")}</span>
              <span className="text-ghana-gold">RSIN:</span>
              <span>{t("RSIN.number")}</span>
              {t("RSIN.description") && (
                <span className="ml-4 col-span-2 text-gray-300 text-sm">
                  {t("RSIN.description")}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-10 pt-6 border-t border-ghana-green-light flex flex-col sm:flex-row justify-between items-center gap-2">
          <p className="text-green-200 text-xs">{t("copyright")}</p>
          {portalUrl && (
            <a
              href={portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={t("subscription.loginHint")}
              className="self-end shrink-0 rounded-lg border border-ghana-gold px-4 py-2 text-sm font-semibold text-ghana-gold hover:bg-ghana-gold hover:text-ghana-green transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ghana-gold sm:self-auto"
            >
              {t("subscription.link")}
            </a>
          )}
          {/* <p className="text-green-300 text-xs">{t("nonprofit")}</p> */}
        </div>
      </div>
    </footer>
  );
}
