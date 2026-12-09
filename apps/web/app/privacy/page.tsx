export const metadata = { title: "ApplyPilot — Privacy policy" };

/** Privacy policy page required for the Chrome Web Store listing (section 13). */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-8 text-sm leading-6">
      <h1 className="text-2xl font-semibold">ApplyPilot privacy policy</h1>
      <p>Last updated: December 2026.</p>
      <p>
        ApplyPilot is a personal tool used by a single person. The Chrome extension autofills job applications
        from that person&apos;s own profile and records the applications they send. It is not offered to the
        public.
      </p>
      <h2 className="text-lg font-semibold">What the extension reads</h2>
      <p>
        On job-application pages, the extension reads the form&apos;s field labels, types and options and the
        job description, and sends them to the owner&apos;s private ApplyPilot server to decide what to fill.
        It does not read other pages, browsing history, cookies or passwords.
      </p>
      <h2 className="text-lg font-semibold">What is stored</h2>
      <p>
        The owner&apos;s profile, answers, resumes, the jobs found, the answers sent and a screenshot of each
        submission are stored in the owner&apos;s own database and private file storage. Sensitive answers and
        email tokens are encrypted at rest. No job-board passwords are stored.
      </p>
      <h2 className="text-lg font-semibold">Third parties</h2>
      <p>
        Form fields, job descriptions and profile facts are sent to Anthropic (Claude) and, as a fallback,
        OpenAI to draft answers. There are no analytics, ads or data sales. Data is never shared with anyone
        else.
      </p>
      <h2 className="text-lg font-semibold">Gmail</h2>
      <p>
        If connected, ApplyPilot reads recent email metadata to update application status (gmail.readonly) and
        can save drafts (gmail.compose). It never sends email. Use of Google user data follows the Google API
        Services User Data Policy, including its Limited Use requirements.
      </p>
      <h2 className="text-lg font-semibold">Deletion</h2>
      <p>The owner can export or delete all data at any time from the dashboard or the database.</p>
    </main>
  );
}
