// Composer footer controls: add menu, mode picker, context meter, attachments, send/stop, popover list.

import { useRef, useState, type Ref } from "react";
import { ComposerPrimitive, useAui } from "@assistant-ui/react";
import {
  ArrowUp,
  AtSign,
  AudioLines,
  Check,
  ChevronDown,
  FastForward,
  Hand,
  Paperclip,
  Pause,
  Plus,
  Slash,
  Sparkles,
  Square,
  X,
  type LucideIcon,
} from "lucide-react";

import type { AcpState, ConfigOptionChoice, PromptAttachmentInput } from "../../lib/acpTypes";
import { useAgentProfile } from "../../lib/agentProfileContext";
import { resolveModeChannel } from "../../lib/modeChannel";
import { badgeLabel, badgeTone, resolveSkillSource, type SkillIndex } from "../../lib/skillProvenance";
import { COMPOSER_BUTTON, COMPOSER_ICON_BUTTON, MENU_HEADING, MENU_OPTION_ROW } from "../../lib/surfaces";
import { DropdownMenu, MenuItem } from "../ContextMenu";
import { ProvenanceBadge } from "../ProvenanceBadge";
import { Tooltip } from "../Tooltip";
import { useOutsideDismiss } from "../useOutsideDismiss";
import { SignInButton, type SignInContext } from "./SignInPopover";
import { useComposerMenuLayout } from "./useComposerMenuLayout";

/** Flat item list shared by the `@` and `/` popovers; `/` passes a skill index for provenance badges. */
export function PopoverItems({ trigger, skillIndex }: { trigger: string; skillIndex?: SkillIndex }) {
  return (
    <ComposerPrimitive.Unstable_TriggerPopoverItems className="max-h-64 overflow-y-auto">
      {(items) =>
        items.length === 0 ? (
          <div className="px-3 py-2 text-[13px] md:text-body text-text-secondary">No matches</div>
        ) : (
          items.map((item, i) => {
            const source = skillIndex ? resolveSkillSource(skillIndex, item.id) : null;
            return (
              <ComposerPrimitive.Unstable_TriggerPopoverItem
                key={item.id}
                item={item}
                index={i}
                className={`group ${MENU_OPTION_ROW} data-highlighted:bg-surface-700/60 data-highlighted:text-text-primary`}
              >
                <span className="font-mono text-text-dim group-data-highlighted:text-text-secondary">{trigger}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="block truncate font-medium text-text-primary">{item.label}</span>
                    {source && <ProvenanceBadge label={badgeLabel(source)} tone={badgeTone(source)} />}
                  </span>
                  {item.description && (
                    <span className="block truncate text-meta text-text-secondary">{item.description}</span>
                  )}
                </span>
              </ComposerPrimitive.Unstable_TriggerPopoverItem>
            );
          })
        )
      }
    </ComposerPrimitive.Unstable_TriggerPopoverItems>
  );
}

export function AttachmentChips({
  attachments,
  onRemove,
}: {
  attachments: PromptAttachmentInput[];
  onRemove: (index: number) => void;
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 px-3 py-1">
      {attachments.map((att, i) => (
        <div
          key={`${att.name ?? att.kind}-${i}`}
          className="group/att relative flex items-center gap-2 rounded-md border border-surface-700 bg-surface-800 py-1 pl-1 pr-2 text-[11px] md:text-meta text-text-secondary"
        >
          {att.kind === "image" ? (
            <img
              src={`data:${att.mimeType};base64,${att.dataB64}`}
              alt={att.name ?? "attachment"}
              className="h-8 w-8 rounded object-cover"
            />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded bg-surface-700">
              <Paperclip className="h-3.5 w-3.5" />
            </span>
          )}
          <span className="max-w-[120px] truncate">{att.name ?? att.kind}</span>
          <button
            type="button"
            aria-label={`Remove ${att.name ?? "attachment"}`}
            title="Remove attachment"
            onClick={() => onRemove(i)}
            className="relative rounded p-0.5 text-text-dim before:absolute before:-inset-3.5 hover:bg-surface-700 hover:text-text-secondary"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function AddMenu({
  attachUnavailable,
  onAttach,
  onMention,
  onCommand,
  onOpenVoice,
}: {
  attachUnavailable: string | null;
  onAttach: () => void;
  onMention: () => void;
  onCommand: () => void;
  onOpenVoice?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const layout = useComposerMenuLayout(open, ref);
  useOutsideDismiss(open, [ref], (e) => {
    setOpen(false);
    if (e.type === "keydown") triggerRef.current?.focus({ preventScroll: true });
  });
  const pick = (action: () => void) => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
    action();
  };
  return (
    <div ref={ref} data-no-bare-shortcuts={open || undefined} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        title="Add"
        aria-label="Add to message"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={COMPOSER_ICON_BUTTON}
      >
        <Plus className="size-4.5" aria-hidden />
      </button>
      {open && (
        <DropdownMenu
          label="Add to message"
          initialFocus="first"
          className={`absolute left-0 z-30 w-60 ${layout.className}`}
          style={layout.style}
        >
          <MenuItem
            role="menuitem"
            icon={<Paperclip />}
            disabled={attachUnavailable !== null}
            detail={attachUnavailable}
            onClick={() => pick(onAttach)}
          >
            Attach files
          </MenuItem>
          <MenuItem role="menuitem" icon={<AtSign />} onClick={() => pick(onMention)}>
            Mention a file
          </MenuItem>
          <MenuItem role="menuitem" icon={<Slash />} onClick={() => pick(onCommand)}>
            Commands
          </MenuItem>
          {onOpenVoice && (
            <MenuItem
              role="menuitem"
              icon={<AudioLines />}
              detail="Hands-free conversation"
              onClick={() => pick(onOpenVoice)}
            >
              Voice mode
            </MenuItem>
          )}
        </DropdownMenu>
      )}
    </div>
  );
}

/** Legacy `session/set_mode`; success arrives as a CurrentModeChanged broadcast. */
async function postLegacyMode(sessionId: string, id: string): Promise<void> {
  try {
    await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/acp/mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode_id: id }),
    });
  } catch {
    // On failure the UI simply stays on the current mode.
  }
}

/** Modes tinted by id so destructive modes stand out. */
const UNRESTRICTED_LOOK = { tone: "text-status-error-text hover:text-status-error-text", Icon: FastForward };
const WARNING_TONE = "text-status-warning-text hover:text-status-warning-text";
const QUIET_TONE = "text-text-secondary hover:text-text-primary";
const MODE_LOOKS: { match: RegExp; tone: string; Icon: LucideIcon }[] = [
  { match: /bypass|yolo/i, ...UNRESTRICTED_LOOK },
  { match: /accept|auto.?edit/i, tone: WARNING_TONE, Icon: FastForward },
  { match: /auto/i, tone: WARNING_TONE, Icon: Sparkles },
  { match: /plan/i, tone: QUIET_TONE, Icon: Pause },
  { match: /default/i, tone: QUIET_TONE, Icon: Hand },
];

export function ModePicker({
  sessionId,
  availableModes,
  currentModeId,
  legacyMode,
  configOptions,
  pendingConfigOption,
  setConfigOption,
  onPicked,
}: {
  sessionId: string;
  availableModes: AcpState["availableModes"];
  currentModeId: string | null;
  legacyMode: AcpState["mode"];
  configOptions: AcpState["configOptions"];
  pendingConfigOption: AcpState["pendingConfigOption"];
  setConfigOption: (configId: string, value: string) => void | Promise<void>;
  onPicked: () => void;
}) {
  const profile = useAgentProfile();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const layout = useComposerMenuLayout(open, ref);
  // Each channel (config option, SessionModeState, claude fallback) pairs with its own write path.
  const channel = resolveModeChannel({
    configOptions,
    availableModes,
    currentModeId,
    legacyMode,
    pendingConfigOption,
    allowLegacyFallback: profile.legacy_mode_fallback,
  });

  useOutsideDismiss(open, [ref], (e) => {
    setOpen(false);
    if (e.type === "keydown") triggerRef.current?.focus({ preventScroll: true });
  });

  if (!channel) return null;
  const current = channel.modes.find((m) => m.id === channel.activeId) ?? channel.modes[0]!;
  const look =
    channel.activeId === profile.yolo_mode_id
      ? UNRESTRICTED_LOOK
      : MODE_LOOKS.find(({ match }) => match.test(channel.activeId));

  const select = (id: string) => {
    setOpen(false);
    onPicked();
    if (id === channel.activeId || id === channel.pendingId) return;
    if (channel.kind === "config") void setConfigOption(channel.configId, id);
    else void postLegacyMode(sessionId, id);
  };

  return (
    <div ref={ref} data-no-bare-shortcuts={open || undefined} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={current.description || `Mode: ${current.name}`}
        aria-label={`Mode: ${current.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${COMPOSER_BUTTON} max-w-full ${look?.tone ?? QUIET_TONE}`}
      >
        {look && <look.Icon className="size-4 shrink-0 @lg/composer:hidden" aria-hidden />}
        <span className={look ? "hidden truncate @lg/composer:inline" : "truncate"}>{current.name}</span>
        <ChevronDown className="hidden size-3.5 shrink-0 opacity-60 @lg/composer:block" aria-hidden />
      </button>
      {open && (
        <DropdownMenu
          label={channel.label}
          initialFocus="checked"
          className={`absolute left-0 z-30 w-60 ${layout.className}`}
          style={layout.style}
        >
          <div className={MENU_HEADING}>{channel.label}</div>
          {channel.modes.map((opt) => {
            const isPending = opt.id === channel.pendingId;
            const isActive = opt.id === channel.activeId;
            return (
              <OptionRow
                key={opt.id}
                role="menuitemradio"
                choice={{ value: opt.id, name: opt.name, description: opt.description }}
                isCurrent={isActive}
                isPending={isPending}
                onPick={() => select(opt.id)}
              />
            );
          })}
        </DropdownMenu>
      )}
    </div>
  );
}

export function OptionRow({
  ref,
  role,
  testId,
  choice,
  isCurrent,
  isPending,
  onPick,
}: {
  ref?: Ref<HTMLButtonElement>;
  role?: "menuitem" | "menuitemradio";
  testId?: string;
  choice: ConfigOptionChoice;
  isCurrent: boolean;
  isPending: boolean;
  onPick: (keyboard: boolean) => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      role={role}
      aria-checked={role === "menuitemradio" ? isCurrent : undefined}
      aria-current={(role !== "menuitemradio" && isCurrent) || undefined}
      tabIndex={role && !isCurrent ? -1 : undefined}
      disabled={isPending}
      onClick={(e) => onPick(e.detail === 0)}
      data-testid={testId}
      className={isCurrent ? MENU_OPTION_ROW.replace("text-text-secondary", "text-text-primary") : MENU_OPTION_ROW}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{choice.name}</span>
        {choice.description && <span className="block text-meta text-text-secondary">{choice.description}</span>}
      </span>
      {isCurrent && !isPending && <Check className="mt-0.5 size-4 shrink-0" aria-hidden />}
      {isPending && <span className="shrink-0 text-[11px] md:text-meta text-text-dim">…</span>}
    </button>
  );
}

function formatCost(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: amount < 1 ? 4 : 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(amount < 1 ? 4 : 2)} ${currency}`;
  }
}

/** The agent's own auth identity. Reporting only: the extension says which
 *  identity is in use, never whether its credentials still work, so a healthy
 *  looking chip is not a claim that the key is valid. */
export function AuthStatusHint({ authStatus, signIn }: { authStatus: AcpState["authStatus"]; signIn?: SignInContext }) {
  // Silence means "not reported", which is not the same as logged out.
  if (!authStatus) return null;
  const loggedOut = authStatus.kind === "none";
  // Account details stay in the tooltip, out of screen shares and recordings.
  const details = [
    authStatus.detail,
    authStatus.account?.email,
    authStatus.account?.organization,
    authStatus.account?.plan,
  ].filter((d): d is string => !!d);
  const explanation = loggedOut
    ? `The agent reports it is not logged in. Prompts will fail until you authenticate.${details.length ? ` ${details.join(" · ")}` : ""}`
    : `This session runs under ${authStatus.label}.${details.length ? ` ${details.join(" · ")}` : ""} Reported by the agent; it does not confirm the credentials are still valid.`;
  if (loggedOut) return <SignInButton label={authStatus.label} explanation={explanation} signIn={signIn} />;
  return (
    <Tooltip text={explanation} multiline>
      <span
        data-testid="composer-auth-status"
        data-auth-kind={authStatus.kind}
        role="img"
        tabIndex={0}
        className="inline-flex max-w-[12rem] items-center gap-1 truncate text-[11px] md:text-meta text-text-dim"
        aria-label={explanation}
      >
        <span className="truncate">{authStatus.label}</span>
      </span>
    </Tooltip>
  );
}

const RING_LENGTH = 2 * Math.PI * 6.5;

export function UsageHint({ usage }: { usage: AcpState["sessionUsage"] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement | null>(null);
  useOutsideDismiss(open, [ref], () => setOpen(false));
  if (!usage || usage.size <= 0) return null;
  const pct = Math.min(100, Math.round((usage.used / usage.size) * 100));
  const tone = pct >= 90 ? "text-status-error-text" : pct >= 75 ? "text-status-warning-text" : "";
  const cost = usage.cost ? formatCost(usage.cost.amount, usage.cost.currency) : null;
  const explanation =
    `Context window: ${usage.used.toLocaleString()} of ${usage.size.toLocaleString()} tokens used (${pct}%).` +
    (cost ? ` ${cost} spent since the last /clear or /compact.` : "");
  return (
    <span className="shrink-0">
      <Tooltip text={explanation} multiline open={open}>
        <button
          ref={ref}
          type="button"
          data-testid="composer-usage"
          aria-label={explanation}
          onClick={() => setOpen((v) => !v)}
          onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
          onFocus={(e) => e.currentTarget.matches(":focus-visible") && setOpen(true)}
          onBlur={() => setOpen(false)}
          className={COMPOSER_ICON_BUTTON}
        >
          <svg viewBox="0 0 16 16" className={`size-4 -rotate-90 ${tone}`} fill="none" strokeWidth="2" aria-hidden>
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" opacity="0.25" />
            <circle
              cx="8"
              cy="8"
              r="6.5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeDasharray={`${(pct / 100) * RING_LENGTH} ${RING_LENGTH}`}
            />
          </svg>
        </button>
      </Tooltip>
    </span>
  );
}

const ROUND_ACTION =
  "inline-flex size-8 max-md:size-11 shrink-0 items-center justify-center rounded-lg transition-colors duration-100";

function sendButtonClass(disabled: boolean) {
  return `${ROUND_ACTION} bg-brand-600 text-text-on-brand ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer hover:bg-brand-hover"}`;
}

/** Remains clickable while disconnected so `sendPrompt` can queue the message. */
export function SendButton({
  connected = true,
  disabled = false,
  waitingFor = null,
  connecting = false,
  title: titleOverride = null,
  label = null,
  onSend,
}: {
  connected?: boolean;
  disabled?: boolean;
  /** Replaces the state's own tooltip, so it says what the composer's reason line says. */
  title?: string | null;
  /** Replaces the state's own accessible name, likewise. */
  label?: string | null;
  /** For a Session that has never started: the Agent it waits for. */
  waitingFor?: string | null;
  /** The Worker is running; only the connection is down. */
  connecting?: boolean;
  onSend: () => void;
}) {
  const disconnectedLabel = waitingFor
    ? `Pending until ${waitingFor} is ready`
    : connecting
      ? "Send while disconnected"
      : "Queue message until session resumes";
  const title =
    titleOverride ??
    (disabled
      ? "Type a message to send"
      : connected
        ? "Send, Enter"
        : waitingFor || connecting
          ? disconnectedLabel
          : "Session not active, will send on resume");
  return (
    <button
      type="button"
      aria-label={label ?? (connected ? "Send message" : disconnectedLabel)}
      title={title}
      onClick={onSend}
      disabled={disabled}
      className={sendButtonClass(disabled)}
    >
      <ArrowUp className="size-4.5" strokeWidth={2.25} aria-hidden />
    </button>
  );
}

export function StopButton({ justSent }: { justSent: () => boolean }) {
  const aui = useAui();
  return (
    <button
      type="button"
      aria-label="Stop"
      title="Stop the agent"
      onClick={() => !justSent() && aui.thread.cancelRun()}
      className={`${ROUND_ACTION} cursor-pointer bg-surface-700 text-text-primary hover:bg-surface-600`}
    >
      <Square className="size-3 fill-current" strokeWidth={0} aria-hidden />
    </button>
  );
}

/** Send beside Stop mid-turn. A steerable, connected agent takes the message into
 *  the running turn; otherwise it queues. */
export function QueueSendButton({
  connected,
  steering,
  waitingFor = null,
  connecting = false,
  disabled = false,
  title: titleOverride = null,
  label = null,
  onSend,
}: {
  connected: boolean;
  steering: boolean;
  /** As on `SendButton`. */
  title?: string | null;
  label?: string | null;
  waitingFor?: string | null;
  connecting?: boolean;
  disabled?: boolean;
  onSend: () => void;
}) {
  const pendingLabel = connected
    ? null
    : waitingFor
      ? `Pending until ${waitingFor} is ready`
      : connecting
        ? "Queue follow-up while disconnected, Enter"
        : null;
  const title =
    titleOverride ??
    (disabled
      ? "Type a message to queue"
      : !connected
        ? (pendingLabel ?? "Queue follow-up, will send on resume, Enter")
        : steering
          ? "Send into the current turn, Enter"
          : "Queue follow-up (sent when current turn ends), Enter");
  return (
    <button
      type="button"
      aria-label={
        label ??
        (connected && steering ? "Send message into the current turn" : (pendingLabel ?? "Queue follow-up message"))
      }
      title={title}
      onClick={onSend}
      disabled={disabled}
      className={sendButtonClass(disabled)}
    >
      <ArrowUp className="size-4.5" strokeWidth={2.25} aria-hidden />
    </button>
  );
}
