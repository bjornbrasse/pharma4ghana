import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/admin-ui";
import { emailPreviewTemplates, renderEmailPreview } from "@/lib/email-previews";

export const metadata: Metadata = { title: "Emails" };

export default async function AdminEmailsPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string | string[]; locale?: string | string[] }>;
}) {
  const params = await searchParams;
  const selectedTemplate = params.template ?? "newsletter-welcome";
  const locale = params.locale ?? "nl";
  const template = emailPreviewTemplates.find((entry) => entry.id === selectedTemplate);
  if (!template || (locale !== "nl" && locale !== "en")) {
    notFound();
  }
  const preview = await renderEmailPreview(template.id, locale);

  return (
    <>
      <PageHeader
        title="Emails"
        description="Read-only previews of the emails sent by Pharma4Ghana, using sample data."
      />
      <section className="mb-6 rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
        <form action="/admin/emails" method="get" className="flex flex-wrap items-end gap-4">
          <div className="min-w-60 flex-1">
            <label
              htmlFor="email-template"
              className="mb-1 block text-sm font-semibold text-gray-700"
            >
              Email template
            </label>
            <select
              id="email-template"
              name="template"
              defaultValue={template.id}
              key={template.id}
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
            >
              {emailPreviewTemplates.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="email-locale"
              className="mb-1 block text-sm font-semibold text-gray-700"
            >
              Language
            </label>
            <select
              id="email-locale"
              name="locale"
              defaultValue={locale}
              key={locale}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
            >
              <option value="nl">Nederlands</option>
              <option value="en">English</option>
            </select>
          </div>
          <button
            type="submit"
            className="rounded-md bg-ghana-green px-4 py-2 text-sm font-semibold text-white hover:bg-ghana-green-dark"
          >
            View preview
          </button>
        </form>
        <p className="mt-4 text-sm text-gray-500">
          Nothing is sent or saved. Names, payment references and unsubscribe links are examples.
        </p>
      </section>
      <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <header className="border-b border-gray-200 px-5 py-4">
          <h2 className="font-semibold text-gray-900">{template.label}</h2>
          <p className="mt-1 text-sm text-gray-600">Subject: {preview.subject}</p>
        </header>
        <iframe
          title="Email preview"
          srcDoc={preview.html}
          sandbox=""
          className="h-[75vh] min-h-128 w-full border-0 bg-gray-100"
        />
      </section>
    </>
  );
}
