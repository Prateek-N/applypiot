import Link from "next/link";
import { AnswerBankPanel } from "@/components/settings/answer-bank";
import { AutomationPanel } from "@/components/settings/automation";
import { ExtensionPanel, GmailPanel } from "@/components/settings/connections";
import { PreferencesPanel } from "@/components/settings/preferences";
import { ProfilePanel, ResumesPanel } from "@/components/settings/profile";
import { TonePanel } from "@/components/settings/tone";
import { getAnswerBank, getPreferences, getProfile, getSettings } from "@/lib/data";
import { gmailConnected } from "@/lib/gmail";
import { cn } from "@/lib/utils";

const TABS = [
  ["profile", "Profile & resumes"],
  ["answers", "Answer bank"],
  ["tone", "Tone"],
  ["preferences", "Search preferences"],
  ["automation", "Automation"],
  ["extension", "Extension"],
  ["gmail", "Gmail"],
] as const;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; gmail?: string }>;
}) {
  const { tab = "profile", gmail } = await searchParams;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Settings</h1>
      <nav className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            href={`/settings?tab=${key}`}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              tab === key
                ? "border-primary font-medium"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      <TabBody tab={tab} gmail={gmail} />
    </div>
  );
}

async function TabBody({ tab, gmail }: { tab: string; gmail?: string }) {
  switch (tab) {
    case "answers":
      return <AnswerBankPanel initial={await getAnswerBank()} />;
    case "tone": {
      const p = await getProfile();
      return (
        <TonePanel
          samples={p.writing_samples}
          tone={p.tone_profile}
          sample={p.tone_sample}
          approved={p.tone_approved}
          banned={p.banned_phrases}
        />
      );
    }
    case "preferences":
      return <PreferencesPanel initial={await getPreferences()} />;
    case "automation": {
      const s = await getSettings();
      return (
        <AutomationPanel
          initial={{
            auto_submit: s.auto_submit,
            daily_cap: s.daily_cap,
            min_score: s.min_score,
            window_start: s.window_start,
            window_end: s.window_end,
            timezone: s.timezone,
            kill_switch: s.kill_switch,
            per_site_submit: s.per_site_submit,
            window_override_until: s.window_override_until?.toISOString() ?? null,
          }}
        />
      );
    }
    case "extension":
      return <ExtensionPanel />;
    case "gmail": {
      const g = await gmailConnected();
      return (
        <GmailPanel
          connected={g ? { email: g.email, last_sync_at: g.last_sync_at?.toISOString() ?? null } : null}
          flash={gmail ?? null}
        />
      );
    }
    default: {
      const p = await getProfile();
      return (
        <div className="space-y-6">
          <ResumesPanel />
          <ProfilePanel
            initial={p.data}
            salary={{ min: p.salary_min, max: p.salary_max, currency: p.salary_currency }}
          />
        </div>
      );
    }
  }
}
