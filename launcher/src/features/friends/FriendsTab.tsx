import { useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Icon } from "@iconify/react";
import { toast } from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { useMinecraftAuthStore } from "../../store/minecraft-auth-store";
import { EmptyState } from "../../components/ui/EmptyState";
import { LoadingSpinner } from "../../components/ui/LoadingSpinner";
import { HeadSlot } from "../../themes/looks/anschnitt/PageHead";
import {
  CLIP_EXTENSIONS,
  FriendsService,
  IMAGE_EXTENSIONS,
  errorText,
  type Friend,
  type FriendMedia,
  type FriendMessage,
  type FriendRequest,
} from "./friends-service";
import { useFriendsStore } from "./friends-store";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { CallButton, CallSettingsButton } from "../calls/CallControls";
import { PlayerFace } from "./PlayerFace";
import "./i18n";

const MAX_TEXT = 256;

const statusKey = (friend: Friend) => (friend.online ? (friend.status === "launcher" ? "launcher" : "game") : "offline");

/** Freunde-Reiter: links Liste und Anfragen, rechts das Gespräch mit dem gewählten Freund. */
export function FriendsTab() {
  const { t } = useTranslation();
  const ready = useFriendsStore((s) => s.ready);
  const available = useFriendsStore((s) => s.available);
  const enabled = useFriendsStore((s) => s.enabled);
  const error = useFriendsStore((s) => s.error);
  const friends = useFriendsStore((s) => s.friends.length);
  const init = useFriendsStore((s) => s.init);
  const setTabOpen = useFriendsStore((s) => s.setTabOpen);
  const account = useMinecraftAuthStore((s) => s.activeAccount);

  useEffect(() => {
    setTabOpen(true);
    return () => setTabOpen(false);
  }, [setTabOpen]);

  // Account gewechselt oder gerade angemeldet: Zustand neu holen und neu verbinden.
  const accountId = account?.id ?? null;
  const firstAccount = useRef(true);
  useEffect(() => {
    if (firstAccount.current) {
      firstAccount.current = false;
      void init();
      return;
    }
    void FriendsService.reconnect()
      .catch(() => undefined)
      .then(() => init());
  }, [accountId, init]);

  if (!ready) return null;
  if (!available) return <EmptyState icon="solar:users-group-rounded-linear" message={t("salami.friends.unavailable")} />;
  if (!enabled) return <Intro signedIn={!!account} />;
  if (!account) return <EmptyState icon="solar:user-cross-linear" message={t("salami.friends.sign_in")} />;

  return (
    // Aussehen: freunde.css. look-friends (Seite), look-friends-side (Liste links), look-friend-row (data-active),
    // look-chat, look-chat-day, look-chat-msg (data-own)
    <div className="look-friends">
      <Connection />
      <aside className="look-friends-side">
        <AddFriend />
        {error && friends > 0 && <p className="schnitt-friends-error">{error}</p>}
        <div className="schnitt-friends-list custom-scrollbar">
          <Requests />
          <FriendList />
        </div>
      </aside>
      <Conversation />
    </div>
  );
}

/** Zustand als Punkt: im Spiel gefüllt, im Launcher nur der Ring, offline keiner. */
function StatusDot({ status }: { status: ReturnType<typeof statusKey> }) {
  return status === "offline" ? null : <span className="schnitt-status" data-status={status} aria-hidden="true" />;
}

/** Erster Besuch: erklären, was Freunde sehen und was gespeichert wird – erst dann einschalten. */
function Intro({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation();
  const setEnabled = useFriendsStore((s) => s.setEnabled);
  const [busy, setBusy] = useState(false);

  const enable = async () => {
    setBusy(true);
    try {
      await setEnabled(true);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="schnitt-intro custom-scrollbar">
      <div className="schnitt-intro-text">
        <h2>{t("salami.friends.intro.title")}</h2>
        <p>{t("salami.friends.intro.text")}</p>
        <ul>
          {["privacy_online", "privacy_storage", "privacy_off"].map((key) => (
            <li key={key}>
              <Icon icon="solar:shield-check-linear" aria-hidden="true" />
              {t(`salami.friends.intro.${key}`)}
            </li>
          ))}
        </ul>
        {signedIn ? (
          <button type="button" className="schnitt-pill schnitt-pill--lg" onClick={enable} disabled={busy}>
            {busy && <Icon icon="svg-spinners:ring-resize" aria-hidden="true" />}
            {t("salami.friends.enable")}
          </button>
        ) : (
          <p className="schnitt-intro-note">{t("salami.friends.sign_in")}</p>
        )}
      </div>
    </div>
  );
}

/** Verbindung, Anruf-Einstellungen und Ausschalten: rechts im Band. */
function Connection() {
  const { t } = useTranslation();
  const connected = useFriendsStore((s) => s.connected);
  const setEnabled = useFriendsStore((s) => s.setEnabled);
  const { confirm, confirmDialog } = useConfirmDialog();

  const disable = async () => {
    const confirmed = await confirm({
      title: t("salami.friends.disable"),
      message: t("salami.friends.disable_confirm"),
      confirmText: t("salami.friends.disable"),
      type: "warning",
    });
    if (!confirmed) return;
    try {
      await setEnabled(false);
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  return (
    <>
      <HeadSlot>
        <span className="schnitt-connection">
          <span className="schnitt-status" data-status={connected ? "game" : "launcher"} aria-hidden="true" />
          {t(connected ? "salami.friends.connected" : "salami.friends.connecting")}
        </span>
        <span className="schnitt-tools">
          <CallSettingsButton />
          <button type="button" onClick={disable} title={t("salami.friends.disable")} aria-label={t("salami.friends.disable")}>
            <Icon icon="solar:power-linear" />
          </button>
        </span>
      </HeadSlot>
      {confirmDialog}
    </>
  );
}

function AddFriend() {
  const { t } = useTranslation();
  const request = useFriendsStore((s) => s.request);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = /^[A-Za-z0-9_]{1,16}$/.test(name.trim());

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      const wanted = name.trim();
      const status = await request(wanted);
      toast.success(t(status === "friends" ? "salami.friends.add.friends" : "salami.friends.add.requested", { name: wanted }));
      setName("");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="schnitt-friends-add">
      <label className="look-input">
        <Icon icon="solar:user-plus-linear" aria-hidden="true" />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={16}
          spellCheck={false}
          placeholder={t("salami.friends.add.placeholder")}
          aria-label={t("salami.friends.add.placeholder")}
        />
      </label>
      <button type="submit" className="schnitt-pill" disabled={!valid || busy}>
        {busy ? <Icon icon="svg-spinners:ring-resize" /> : t("salami.friends.add.button")}
      </button>
    </form>
  );
}

function Requests() {
  const { t } = useTranslation();
  const incoming = useFriendsStore((s) => s.incoming);
  const outgoing = useFriendsStore((s) => s.outgoing);
  const hasFriends = useFriendsStore((s) => s.friends.length > 0);
  const respond = useFriendsStore((s) => s.respond);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (action: "accept" | "deny", uuid: string) => {
    setBusy(uuid);
    try {
      await respond(action, uuid);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const row = (request: FriendRequest, mine: boolean) => (
    <div key={request.uuid} className="schnitt-request">
      <PlayerFace uuid={request.uuid} />
      <b title={request.name}>{request.name}</b>
      {!mine && (
        <RowButton
          icon="solar:check-circle-linear"
          title={t("salami.friends.requests.accept")}
          onClick={() => act("accept", request.uuid)}
          disabled={busy === request.uuid}
          accept
        />
      )}
      <RowButton
        icon="solar:close-circle-linear"
        title={t(mine ? "salami.friends.requests.cancel" : "salami.friends.requests.deny")}
        onClick={() => act("deny", request.uuid)}
        disabled={busy === request.uuid}
      />
    </div>
  );

  if (incoming.length === 0 && outgoing.length === 0) return null;
  return (
    <>
      {incoming.length > 0 && (
        <>
          <h3>{t("salami.friends.requests.incoming")}</h3>
          {incoming.map((r) => row(r, false))}
        </>
      )}
      {outgoing.length > 0 && (
        <>
          <h3>{t("salami.friends.requests.outgoing")}</h3>
          {outgoing.map((r) => row(r, true))}
        </>
      )}
      {hasFriends && <h3>{t("salami.friends.title")}</h3>}
    </>
  );
}

function RowButton({
  icon,
  title,
  onClick,
  disabled,
  accept,
}: {
  icon: string;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  accept?: boolean;
}) {
  return (
    <button type="button" className="schnitt-icon-btn" title={title} aria-label={title} onClick={onClick} disabled={disabled} data-accept={accept}>
      <Icon icon={icon} />
    </button>
  );
}

function FriendList() {
  const { t } = useTranslation();
  const friends = useFriendsStore((s) => s.friends);
  const unread = useFriendsStore((s) => s.unread);
  const activeUuid = useFriendsStore((s) => s.activeUuid);
  const select = useFriendsStore((s) => s.select);

  return (
    <>
      {friends.map((friend) => {
        const status = statusKey(friend);
        const count = unread[friend.uuid] ?? 0;
        return (
          // Anrufen-Knopf liegt neben der Zeile (Knöpfe dürfen nicht verschachtelt sein)
          <div key={friend.uuid} className="schnitt-friend">
            <button
              type="button"
              onClick={() => void select(friend.uuid).catch((error) => toast.error(errorText(error)))}
              data-active={friend.uuid === activeUuid || undefined}
              data-offline={!friend.online || undefined}
              aria-current={friend.uuid === activeUuid || undefined}
              className="look-friend-row"
            >
              <PlayerFace uuid={friend.uuid} />
              <span className="schnitt-friend-name">
                <b title={friend.name}>{friend.name}</b>
                <span>
                  <StatusDot status={status} />
                  {t(`salami.friends.status.${status}`)}
                </span>
              </span>
              {count > 0 && <span className="schnitt-count">{count}</span>}
              {friend.callable && friend.online && <span className="schnitt-friend-gap" aria-hidden="true" />}
            </button>
            <CallButton friend={friend} />
          </div>
        );
      })}
    </>
  );
}

function Conversation() {
  const { t, i18n } = useTranslation();
  const me = useFriendsStore((s) => s.me);
  const error = useFriendsStore((s) => s.error);
  const hasFriends = useFriendsStore((s) => s.friends.length > 0);
  const activeUuid = useFriendsStore((s) => s.activeUuid);
  const friend = useFriendsStore((s) => s.friends.find((f) => f.uuid === s.activeUuid) ?? null);
  const messages = useFriendsStore((s) => (s.activeUuid ? s.conversations[s.activeUuid] : undefined));
  const sendText = useFriendsStore((s) => s.sendText);
  const sendFile = useFriendsStore((s) => s.sendFile);
  const respond = useFriendsStore((s) => s.respond);
  const { confirm, confirmDialog } = useConfirmDialog();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages?.length, activeUuid]);
  useEffect(() => {
    setText("");
    inputRef.current?.focus();
  }, [activeUuid]);

  const days = useMemo(() => groupByDay(messages ?? [], i18n.language, t), [messages, i18n.language, t]);

  if (!friend || !me) {
    if (error && !hasFriends) return <EmptyState icon="solar:cloud-cross-linear" message={error} />;
    if (!me) return <LoadingSpinner className="h-full w-full" />;
    return hasFriends ? (
      <EmptyState icon="solar:chat-round-dots-linear" message={t("salami.friends.chat.pick")} description={t("salami.friends.chat.pick_hint")} />
    ) : (
      <EmptyState icon="solar:users-group-rounded-linear" message={t("salami.friends.list.empty")} description={t("salami.friends.list.empty_hint")} />
    );
  }

  const status = statusKey(friend);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      await sendText(text);
      setText("");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const attach = async () => {
    const picked = await open({
      multiple: true,
      filters: [{ name: t("salami.friends.chat.attach_filter"), extensions: [...IMAGE_EXTENSIONS, ...CLIP_EXTENSIONS] }],
    });
    const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
    for (const path of paths.slice(0, 5)) {
      setUploading((n) => n + 1);
      try {
        await sendFile(path);
      } catch (error) {
        toast.error(errorText(error));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const remove = async () => {
    const confirmed = await confirm({
      title: t("salami.friends.chat.remove"),
      message: t("salami.friends.chat.remove_confirm", { name: friend.name }),
      confirmText: t("salami.friends.chat.remove"),
      type: "danger",
    });
    if (!confirmed) return;
    try {
      await respond("remove", friend.uuid);
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  return (
    <section className="look-chat">
      <header className="schnitt-chat-head">
        <PlayerFace uuid={friend.uuid} size={44} />
        <div className="schnitt-friend-name">
          <h2 title={friend.name}>{friend.name}</h2>
          <span>
            <StatusDot status={status} />
            {t(`salami.friends.status.${status}`)}
          </span>
        </div>
        <CallButton friend={friend} />
        <RowButton icon="solar:user-minus-linear" title={t("salami.friends.chat.remove")} onClick={() => void remove()} />
      </header>

      <div className="schnitt-chat-log custom-scrollbar">
        {!messages && <LoadingSpinner size="sm" className="h-full w-full" />}
        {messages && messages.length === 0 && <EmptyState icon="solar:chat-round-line-linear" message={t("salami.friends.chat.empty")} compact />}
        {days.map((day) => (
          <div key={day.label}>
            <p className="look-chat-day">{day.label}</p>
            {day.messages.map((message) => (
              <Bubble key={message.id} message={message} mine={message.from === me.uuid} language={i18n.language} />
            ))}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="schnitt-chat-form">
        <button
          type="button"
          className="schnitt-icon-btn"
          onClick={() => void attach()}
          title={`${t("salami.friends.chat.attach")} – ${t("salami.friends.chat.limits")}`}
          aria-label={t("salami.friends.chat.attach")}
          disabled={uploading > 0}
        >
          <Icon icon={uploading > 0 ? "svg-spinners:ring-resize" : "solar:gallery-add-linear"} />
        </button>
        <label className="look-input">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_TEXT}
            placeholder={uploading > 0 ? t("salami.friends.chat.uploading") : t("salami.friends.chat.placeholder", { name: friend.name })}
            aria-label={t("salami.friends.chat.placeholder", { name: friend.name })}
          />
          {text.length > MAX_TEXT - 40 && <span className="schnitt-chat-left">{MAX_TEXT - text.length}</span>}
        </label>
        <button type="submit" className="schnitt-pill schnitt-pill--lg" disabled={!text.trim() || sending}>
          {t("salami.friends.chat.send")}
        </button>
      </form>
      {confirmDialog}
    </section>
  );
}

function groupByDay(messages: FriendMessage[], language: string, t: (key: string) => string) {
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86_400_000).toDateString();
  const format = new Intl.DateTimeFormat(language || undefined, { day: "numeric", month: "long", year: "numeric" });
  const days: { label: string; messages: FriendMessage[] }[] = [];
  for (const message of messages) {
    const date = new Date(message.at);
    const key = date.toDateString();
    const label = key === today ? t("salami.friends.today") : key === yesterday ? t("salami.friends.yesterday") : format.format(date);
    const last = days[days.length - 1];
    if (last?.label === label) last.messages.push(message);
    else days.push({ label, messages: [message] });
  }
  return days;
}

function Bubble({ message, mine, language }: { message: FriendMessage; mine: boolean; language: string }) {
  const time = new Intl.DateTimeFormat(language || undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(message.at));
  return (
    <div className="look-chat-msg" data-own={mine || undefined}>
      {message.media ? <Media media={message.media} /> : <p>{message.text}</p>}
      <time>{time}</time>
    </div>
  );
}

/** Bild oder Clip einer Nachricht: wird beim ersten Anzeigen in den Launcher-Ordner geladen. */
function Media({ media }: { media: FriendMedia }) {
  const { t } = useTranslation();
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [large, setLarge] = useState(false);

  useEffect(() => {
    if (media.expired) return;
    let cancelled = false;
    FriendsService.media(media.id, media.mime)
      .then((path) => {
        if (!cancelled) setSrc(convertFileSrc(path));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [media.id, media.mime, media.expired]);

  if (media.expired || failed) {
    return (
      <p className="schnitt-chat-gone">
        <Icon icon={media.kind === "clip" ? "solar:videocamera-record-linear" : "solar:gallery-linear"} aria-hidden="true" />
        <span>
          {media.name} – {t(media.expired ? "salami.friends.media.expired" : "salami.friends.media.failed")}
        </span>
      </p>
    );
  }
  if (!src) {
    return (
      <p className="schnitt-chat-gone">
        <Icon icon="svg-spinners:ring-resize" aria-hidden="true" />
        <span>
          {media.name} – {t("salami.friends.media.loading")}
        </span>
      </p>
    );
  }
  return (
    <div className="schnitt-chat-media">
      {media.kind === "clip" ? (
        <video src={src} controls preload="metadata" />
      ) : (
        <img src={src} alt={media.name} onClick={() => setLarge((v) => !v)} data-large={large || undefined} draggable={false} />
      )}
      <span title={media.name}>{media.name}</span>
    </div>
  );
}
