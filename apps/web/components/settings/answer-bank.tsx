"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Button, Card, CardTitle, Input, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/utils";

interface Entry {
  id: string;
  canonical_question: string;
  aliases: string[];
  answer: string;
  answer_type: "text" | "yes_no" | "choice" | "number";
  sensitive: boolean;
  auto_ok: boolean;
  source: "seed" | "me" | "learned";
}

/** Answer bank editor (F1.2, F1.4). Sensitive answers are encrypted at rest and need auto_ok to auto-submit. */
export function AnswerBankPanel({ initial }: { initial: Entry[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const rows = useMemo(
    () =>
      initial.filter(
        (e) =>
          (!showEmpty || !e.answer.trim()) &&
          `${e.canonical_question} ${e.aliases.join(" ")} ${e.answer}`
            .toLowerCase()
            .includes(filter.toLowerCase()),
      ),
    [initial, filter, showEmpty],
  );
  const empty = initial.filter((e) => !e.answer.trim()).length;

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>Answer bank ({initial.length})</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Filter…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="max-w-xs"
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />
            Only unanswered ({empty})
          </label>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const r = await api<{ seeded: number }>("/api/answers", {
                method: "POST",
                json: { seed: true },
              });
              alert(`Added ${r.seeded} common questions.`);
              router.refresh();
            }}
          >
            Load ~40 common questions
          </Button>
        </div>
      </Card>
      <NewEntry onSaved={() => router.refresh()} />
      <div className="space-y-2">
        {rows.map((e) => (
          <EntryRow key={e.id} entry={e} onChanged={() => router.refresh()} />
        ))}
      </div>
    </div>
  );
}

function EntryRow({ entry, onChanged }: { entry: Entry; onChanged: () => void }) {
  const [e, setE] = useState(entry);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Entry>) => {
    setE({ ...e, ...patch });
    setDirty(true);
  };
  async function save() {
    setSaving(true);
    try {
      await api(`/api/answers/${e.id}`, {
        method: "PATCH",
        json: {
          canonical_question: e.canonical_question,
          aliases: e.aliases,
          answer: e.answer,
          answer_type: e.answer_type,
          sensitive: e.sensitive,
          auto_ok: e.auto_ok,
        },
      });
      setDirty(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card className="p-3">
      <div className="grid gap-2 md:grid-cols-[2fr_2fr_auto]">
        <div>
          <Input
            value={e.canonical_question}
            onChange={(x) => set({ canonical_question: x.target.value })}
            className="font-medium"
          />
          <Input
            className="mt-1 h-8 text-xs"
            value={e.aliases.join(" | ")}
            placeholder="Aliases, separated by |"
            onChange={(x) =>
              set({
                aliases: x.target.value
                  .split("|")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>
        <Textarea
          rows={2}
          value={e.answer}
          placeholder={e.sensitive ? "Sensitive — encrypted at rest" : "Your answer"}
          onChange={(x) => set({ answer: x.target.value })}
        />
        <div className="flex flex-col gap-1 text-xs">
          <Select
            value={e.answer_type}
            onChange={(x) => set({ answer_type: x.target.value as Entry["answer_type"] })}
            className="h-8"
          >
            <option value="text">text</option>
            <option value="yes_no">yes/no</option>
            <option value="choice">choice</option>
            <option value="number">number</option>
          </Select>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={e.sensitive}
              onChange={(x) => set({ sensitive: x.target.checked })}
            />{" "}
            sensitive
          </label>
          <label
            className="flex items-center gap-1"
            title="Allow this sensitive answer in overnight auto-submits"
          >
            <input type="checkbox" checked={e.auto_ok} onChange={(x) => set({ auto_ok: x.target.checked })} />{" "}
            auto OK
          </label>
          <div className="flex items-center gap-1">
            <Badge>{e.source}</Badge>
            {dirty ? (
              <Button size="sm" onClick={save} disabled={saving}>
                Save
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={() =>
                confirm("Delete this entry?") &&
                api(`/api/answers/${e.id}`, { method: "DELETE" }).then(onChanged)
              }
            >
              ✕
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function NewEntry({ onSaved }: { onSaved: () => void }) {
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  return (
    <Card className="flex flex-wrap items-end gap-2 p-3">
      <Input
        placeholder="New question"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="max-w-md"
      />
      <Input placeholder="Answer" value={a} onChange={(e) => setA(e.target.value)} className="max-w-md" />
      <Button
        size="sm"
        disabled={!q.trim()}
        onClick={async () => {
          try {
            await api("/api/answers", { method: "POST", json: { canonical_question: q, answer: a } });
            setQ("");
            setA("");
            onSaved();
          } catch (e) {
            alert(e instanceof Error ? e.message : "Failed");
          }
        }}
      >
        Add
      </Button>
    </Card>
  );
}
