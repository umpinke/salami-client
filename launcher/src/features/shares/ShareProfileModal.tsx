import { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";

import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/buttons/Button";
import type { Profile } from "../../types/profile";
import { errorText, FriendsService } from "../friends/friends-service";
import { SharesService, type Share, type ShareAccess, type ShareContents } from "./shares-service";

const ACCESS: { id: ShareAccess; icon: string }[] = [
  { id: "everyone", icon: "solar:global-linear" },
  { id: "friends", icon: "solar:users-group-rounded-linear" },
  { id: "people", icon: "solar:user-check-linear" },
];
const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;

/** Ein Profil per Code teilen: Freigabe wählen, Code bekommen, eigene Codes ändern oder löschen. */
export function ShareProfileModal({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [access, setAccess] = useState<ShareAccess>("everyone");
  const [people, setPeople] = useState<string[]>([]);
  const [contents, setContents] = useState<ShareContents | null>(null);
  const [shares, setShares] = useState<Share[]>([]);
  /** Der gerade erstellte oder zum Ändern geöffnete Code. */
  const [current, setCurrent] = useState<Share | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    SharesService.contents(profile.id).then(setContents).catch(() => undefined);
    SharesService.list().then((r) => setShares(r.shares)).catch(() => undefined);
  }, [profile.id]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      const names = access === "people" ? people : [];
      if (editing && current) {
        const next = await SharesService.update(current.code, access, names);
        setShares((all) => all.map((s) => (s.code === next.code ? next : s)));
        setCurrent(next);
        toast.success(t("salami.shares.saved"));
      } else {
        const next = await SharesService.create(profile.id, access, names);
        setShares((all) => [next, ...all]);
        setCurrent(next);
      }
      setEditing(false);
    });

  const edit = (share: Share) => {
    setCurrent(share);
    setAccess(share.access);
    setPeople(share.people.map((p) => p.name));
    setEditing(true);
  };

  const remove = (share: Share) =>
    run(async () => {
      await SharesService.remove(share.code);
      setShares((all) => all.filter((s) => s.code !== share.code));
      if (current?.code === share.code) startNew();
      toast.success(t("salami.shares.deleted"));
    });

  const startNew = () => {
    setCurrent(null);
    setEditing(false);
  };

  const copy = async (code: string) => {
    await writeText(code).catch(() => undefined);
    toast.success(t("salami.shares.copied"));
  };

  const accessLabel = (share: Share) =>
    share.access === "people" ? share.people.map((p) => p.name).join(", ") : t(`salami.shares.access.${share.access}`);
  const done = current && !editing;

  return (
    <Modal
      title={t("salami.shares.title", { name: profile.name })}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex justify-end gap-3">
          {current && (
            <Button variant="secondary" size="md" onClick={startNew} disabled={busy}>
              {t("salami.shares.new")}
            </Button>
          )}
          {done ? (
            <Button variant="3d" size="md" onClick={() => void copy(current.code)} icon={<Icon icon="solar:copy-linear" className="h-5 w-5" />}>
              {t("salami.shares.copy")}
            </Button>
          ) : (
            <Button
              variant="3d"
              size="md"
              onClick={() => void submit()}
              disabled={busy || (access === "people" && people.length === 0)}
              icon={busy ? <Icon icon="svg-spinners:ring-resize" className="h-4 w-4" /> : null}
            >
              {busy ? t("salami.shares.creating") : t(editing ? "salami.shares.save" : "salami.shares.create")}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-5 p-6">
        {current && <CodeTicket code={current.code} hint={done ? t("salami.shares.ready.text") : undefined} label={t("salami.shares.ready")} />}

        {!done && (
          <>
            <div className="space-y-2">
              <h3 className="schnitt-dlg-title">{t("salami.shares.who")}</h3>
              {ACCESS.map(({ id, icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={access === id}
                  data-selected={access === id || undefined}
                  onClick={() => setAccess(id)}
                  className="look-option flex w-full items-center gap-4 px-4 py-3 text-left"
                >
                  <Icon icon={icon} className="schnitt-dlg-symbol" />
                  <span className="min-w-0 flex-1">
                    <span className="schnitt-dlg-name block">{t(`salami.shares.access.${id}`)}</span>
                    <span className="schnitt-dlg-hint block">{t(`salami.shares.access.${id}.text`)}</span>
                  </span>
                </button>
              ))}
            </div>
            {access === "people" && <PeoplePicker people={people} onChange={setPeople} />}
          </>
        )}

        {!current && contents && (
          <div className="schnitt-dlg-hint space-y-1">
            <p>{t("salami.shares.contents", { count: contents.modCount })}</p>
            <p>{t("salami.shares.contents.not")}</p>
            {contents.skipped.length > 0 && (
              <p className="schnitt-dlg-warn">{t("salami.shares.contents.skipped", { names: contents.skipped.join(", ") })}</p>
            )}
          </div>
        )}

        {shares.length > 0 && (
          <div className="space-y-2">
            <h3 className="schnitt-dlg-title">{t("salami.shares.mine")}</h3>
            <div className="max-h-56 overflow-y-auto">
              {shares.map((share) => (
                <div key={share.code} data-selected={share.code === current?.code || undefined} className="schnitt-row grid-cols-[104px_minmax(0,1fr)_auto]">
                  <button type="button" onClick={() => void copy(share.code)} title={t("salami.shares.copy")} className="schnitt-dlg-code schnitt-dlg-code--sm">
                    {share.code}
                  </button>
                  <div className="min-w-0">
                    <div className="schnitt-dlg-name truncate" title={share.name}>{share.name}</div>
                    <div className="schnitt-dlg-hint truncate">
                      {accessLabel(share)} · {t("salami.shares.used", { count: share.uses })} ·{" "}
                      {t("salami.shares.until", { date: new Date(share.expires).toLocaleDateString(i18n.language) })}
                    </div>
                  </div>
                  <div className="schnitt-tools">
                    <button type="button" disabled={busy} onClick={() => edit(share)} title={t("salami.shares.change")} aria-label={t("salami.shares.change")}>
                      <Icon icon="solar:pen-linear" />
                    </button>
                    <button type="button" disabled={busy} onClick={() => void remove(share)} title={t("salami.shares.delete")} aria-label={t("salami.shares.delete")}>
                      <Icon icon="solar:trash-bin-trash-linear" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Der Code groß zum Abtippen und Vorlesen. */
function CodeTicket({ code, label, hint }: { code: string; label: string; hint?: string }) {
  return (
    <div className="schnitt-dlg-ticket">
      <span className="schnitt-dlg-hint">{label}</span>
      <span className="schnitt-dlg-code select-text">{code}</span>
      {hint && <p className="schnitt-dlg-hint">{hint}</p>}
    </div>
  );
}

/** Spieler aussuchen: aus der Freundesliste antippen oder per Minecraft-Name dazuschreiben. */
function PeoplePicker({ people, onChange }: { people: string[]; onChange: (people: string[]) => void }) {
  const { t } = useTranslation();
  const [friends, setFriends] = useState<string[]>([]);
  const [name, setName] = useState("");
  const has = (n: string) => people.some((p) => p.toLowerCase() === n.toLowerCase());

  useEffect(() => {
    FriendsService.overview().then((o) => setFriends(o.friends.map((f) => f.name))).catch(() => undefined);
  }, []);

  const add = (n: string) => {
    if (PLAYER_NAME.test(n) && !has(n)) onChange([...people, n]);
    setName("");
  };
  const suggestions = friends.filter((f) => !has(f) && f.toLowerCase().includes(name.trim().toLowerCase()));

  return (
    <div className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(name.trim());
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={16}
          placeholder={t("salami.shares.people.placeholder")}
          spellCheck={false}
          className="look-input h-10 min-w-0 flex-1 px-3.5 text-[15px] outline-none"
          aria-label={t("salami.shares.people.placeholder")}
        />
        <Button type="submit" variant="secondary" disabled={!PLAYER_NAME.test(name.trim())}>
          {t("salami.shares.people.add")}
        </Button>
      </form>
      {people.length === 0 ? (
        <p className="schnitt-dlg-hint">{t("salami.shares.people.empty")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <Button
              key={p}
              variant="secondary"
              size="sm"
              onClick={() => onChange(people.filter((x) => x !== p))}
              aria-label={t("salami.shares.people.remove", { name: p })}
              icon={<Icon icon="lucide:x" className="h-4 w-4" />}
              iconPosition="right"
            >
              {p}
            </Button>
          ))}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="space-y-1.5">
          <p className="schnitt-dlg-hint">{t("salami.shares.people.friends")}</p>
          <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
            {suggestions.map((f) => (
              <Button key={f} variant="ghost" size="sm" onClick={() => add(f)} icon={<Icon icon="lucide:plus" className="h-4 w-4" />}>
                {f}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
