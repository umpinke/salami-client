import { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";

import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/buttons/Button";
import { FK_CARD_CLASS, FK_INPUT_CLASS, FK_SOFT_BUTTON_CLASS, fkCardStyle } from "../../components/profiles/v3/shared/feinkost";
import { SALAMI_COLORS } from "../../themes/salami/salami-theme";
import { useThemeStore } from "../../store/useThemeStore";
import type { Profile } from "../../types/profile";
import { errorText, FriendsService } from "../friends/friends-service";
import { SharesService, type Share, type ShareAccess, type ShareContents } from "./shares-service";

const ACCESS: { id: ShareAccess; icon: string }[] = [
  { id: "everyone", icon: "solar:global-bold" },
  { id: "friends", icon: "solar:users-group-rounded-bold" },
  { id: "people", icon: "solar:user-check-bold" },
];
const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;

/** Ein Profil per Code teilen: Freigabe wählen, Code bekommen, eigene Codes ändern oder löschen. */
export function ShareProfileModal({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const accent = useThemeStore((state) => state.accentColor.value);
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
      titleIcon={<Icon icon="solar:share-bold" className="h-6 w-6" />}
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
            <Button variant="3d" size="md" onClick={() => void copy(current.code)} icon={<Icon icon="solar:copy-bold" className="h-5 w-5" />}>
              {t("salami.shares.copy")}
            </Button>
          ) : (
            <Button
              variant="3d"
              size="md"
              onClick={() => void submit()}
              disabled={busy || (access === "people" && people.length === 0)}
              icon={<Icon icon={busy ? "svg-spinners:ring-resize" : "solar:key-bold"} className="h-5 w-5" />}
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
              <h3 className="font-minecraft text-base text-white">{t("salami.shares.who")}</h3>
              {ACCESS.map(({ id, icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={access === id}
                  onClick={() => setAccess(id)}
                  className={`flex w-full items-center gap-4 px-4 py-3 text-left ${FK_CARD_CLASS}`}
                  style={fkCardStyle(accent, access === id)}
                >
                  <Icon icon={icon} className="h-6 w-6 flex-shrink-0" style={{ color: access === id ? accent : "rgba(255,255,255,0.45)" }} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-minecraft text-sm text-white">{t(`salami.shares.access.${id}`)}</span>
                    <span className="block text-xs text-white/55">{t(`salami.shares.access.${id}.text`)}</span>
                  </span>
                  <Icon
                    icon={access === id ? "solar:check-circle-bold" : "solar:round-alt-arrow-right-linear"}
                    className={`h-5 w-5 flex-shrink-0 ${access === id ? "" : "opacity-0"}`}
                    style={{ color: accent }}
                  />
                </button>
              ))}
            </div>
            {access === "people" && <PeoplePicker people={people} onChange={setPeople} />}
          </>
        )}

        {!current && contents && (
          <div className="space-y-1 text-xs leading-relaxed text-white/55">
            <p>{t("salami.shares.contents", { count: contents.modCount })}</p>
            <p>{t("salami.shares.contents.not")}</p>
            {contents.skipped.length > 0 && (
              <p className="text-amber-300/80">{t("salami.shares.contents.skipped", { names: contents.skipped.join(", ") })}</p>
            )}
          </div>
        )}

        {shares.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-minecraft text-base text-white">{t("salami.shares.mine")}</h3>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {shares.map((share) => (
                <div key={share.code} className={`flex items-center gap-3 px-3 py-2 ${FK_CARD_CLASS}`} style={fkCardStyle(accent, false, share.code === current?.code)}>
                  <button type="button" onClick={() => void copy(share.code)} title={t("salami.shares.copy")} className="font-minecraft text-sm tracking-wider" style={{ color: SALAMI_COLORS.fat }}>
                    {share.code}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs text-white/80">{share.name}</div>
                    <div className="truncate text-[11px] text-white/45">
                      {accessLabel(share)} · {t("salami.shares.used", { count: share.uses })} ·{" "}
                      {t("salami.shares.until", { date: new Date(share.expires).toLocaleDateString(i18n.language) })}
                    </div>
                  </div>
                  <button type="button" disabled={busy} onClick={() => edit(share)} title={t("salami.shares.change")} aria-label={t("salami.shares.change")} className={`p-2 ${FK_SOFT_BUTTON_CLASS}`}>
                    <Icon icon="solar:pen-bold" className="h-4 w-4" />
                  </button>
                  <button type="button" disabled={busy} onClick={() => void remove(share)} title={t("salami.shares.delete")} aria-label={t("salami.shares.delete")} className={`p-2 ${FK_SOFT_BUTTON_CLASS}`}>
                    <Icon icon="solar:trash-bin-trash-bold" className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Der Code groß auf einem Theken-Etikett (Creme, Lochung links und rechts). */
function CodeTicket({ code, label, hint }: { code: string; label: string; hint?: string }) {
  return (
    <div className="space-y-2">
      <div
        className="relative flex flex-col items-center overflow-hidden px-6 py-5"
        style={{ backgroundColor: SALAMI_COLORS.fat, color: SALAMI_COLORS.pepper, borderRadius: "var(--border-radius)", boxShadow: `0 4px 0 ${SALAMI_COLORS.casing}` }}
      >
        <span className="font-minecraft text-xs opacity-70">{label}</span>
        <span className="select-text font-minecraft text-4xl tracking-[0.14em]">{code}</span>
        {["left-3", "right-3"].map((side) => (
          <span key={side} className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full ${side}`} style={{ backgroundColor: SALAMI_COLORS.casing }} />
        ))}
      </div>
      {hint && <p className="text-center text-xs text-white/60">{hint}</p>}
    </div>
  );
}

/** Spieler aussuchen: aus der Freundesliste antippen oder per Minecraft-Name dazuschreiben. */
function PeoplePicker({ people, onChange }: { people: string[]; onChange: (people: string[]) => void }) {
  const { t } = useTranslation();
  const accent = useThemeStore((state) => state.accentColor.value);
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
          className={`min-w-0 flex-1 px-3 py-2 text-sm ${FK_INPUT_CLASS}`}
        />
        <button type="submit" disabled={!PLAYER_NAME.test(name.trim())} className={`px-4 py-2 font-minecraft text-sm disabled:opacity-40 ${FK_SOFT_BUTTON_CLASS}`}>
          {t("salami.shares.people.add")}
        </button>
      </form>
      {people.length === 0 ? (
        <p className="text-xs text-white/50">{t("salami.shares.people.empty")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {people.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChange(people.filter((x) => x !== p))}
              aria-label={t("salami.shares.people.remove", { name: p })}
              className="flex items-center gap-2 px-3 py-1.5 text-sm"
              style={{ backgroundColor: accent, color: SALAMI_COLORS.fat, borderRadius: "calc(var(--border-radius) * 0.8)" }}
            >
              {p}
              <Icon icon="solar:close-circle-bold" className="h-4 w-4 opacity-80" />
            </button>
          ))}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-white/50">{t("salami.shares.people.friends")}</p>
          <div className="flex max-h-24 flex-wrap gap-2 overflow-y-auto">
            {suggestions.map((f) => (
              <button key={f} type="button" onClick={() => add(f)} className={`flex items-center gap-1.5 px-3 py-1.5 text-sm ${FK_SOFT_BUTTON_CLASS}`}>
                <Icon icon="solar:add-circle-bold" className="h-4 w-4 opacity-60" />
                {f}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
