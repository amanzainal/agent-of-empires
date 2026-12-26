// One menu for the model, its effort and switches, and the provider. Each stays on the confirmed value while the
// pending choice is disabled.

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import type { ConfigOptionChoice, ConfigOptionDescriptor, AcpState } from "../../lib/acpTypes";
import { useAgentDisplayNames } from "../../lib/agentDisplayName";
import { loadSessionModelDefault, saveAgentModelDefault, type AgentModelDefault } from "../../lib/agentModelDefault";
import { useIsCoarsePointer } from "../../hooks/useIsCoarsePointer";
import { isImeComposing } from "../../lib/ime";
import { COMPOSER_BUTTON, INPUT, MENU, MENU_HEADING, MENU_ITEM } from "../../lib/surfaces";
import { REJECTED_ERROR, UNCERTAIN_ERROR } from "../../lib/settingsStore";
import { toastBus } from "../../lib/toastBus";
import { useOutsideDismiss } from "../useOutsideDismiss";
import { AuthStatusHint, OptionRow } from "./ComposerControls";
import { useComposerMenuLayout } from "./useComposerMenuLayout";

/** The Session whose next spawn's default the picker offers; the Daemon names the profile and Agent it saves under. */
export interface ModelDefaultTarget {
  sessionId: string;
  /** The Agent the Session runs as now, so a switch reloads the default. */
  agent: string;
  /** Opens Settings › Defaults at the Agent defaults row. */
  open: () => void;
}

interface Props {
  configOptions: AcpState["configOptions"];
  pendingConfigOption: AcpState["pendingConfigOption"];
  onSetConfigOption: (configId: string, value: string) => void | Promise<void>;
  /** Pinned LLM backend, or null when the host environment decides. */
  provider?: string | null;
  /** The provider value in flight, if any. */
  providerPending?: string | null;
  /** Absent for a session whose agent does not route through a provider. */
  onSetProvider?: (provider: string) => void | Promise<void>;
  /** Why the provider cannot change right now, if it cannot. */
  providerLockedReason?: string | null;
  /** Offers the picked model as the Agent's default; absent where Settings can't be written. */
  modelDefault?: ModelDefaultTarget | null;
  authStatus?: AcpState["authStatus"];
  onPicked?: () => void;
}

/** Synthetic id; aoe owns this pick, so it is not an agent config option. */
const PROVIDER_OPTION_ID = "aoe-provider";
const PROVIDERS: ConfigOptionChoice[] = [
  { value: "api", name: "Anthropic API", description: "Direct api.anthropic.com" },
  { value: "bedrock", name: "Bedrock", description: "AWS credentials from the host" },
  { value: "vertex", name: "Vertex AI", description: "GCP credentials from the host" },
];
const SEARCH_MIN_MODELS = 8;
const SECTION = "border-t border-surface-700/50";
/** The model default row, pinned under the list as it scrolls. */
const FOOTER_ROW = "sticky bottom-0 border-t border-surface-700/50 bg-surface-800";

function findByCategory(
  options: ConfigOptionDescriptor[],
  category: "model" | "thought_level",
): ConfigOptionDescriptor | undefined {
  return options.find((o) => o.category === category);
}

/** Fast mode and Ultracode arrive as `model_config` selects with exactly on/off choices. */
function isModelConfigToggle(option: ConfigOptionDescriptor): boolean {
  const values = option.options.map((o) => o.value).sort();
  return option.category === "model_config" && values.length === 2 && values[0] === "off" && values[1] === "on";
}

/** While unpinned the list leads with an entry naming that state. There is no way back to unpinned once a
 *  provider is chosen. */
function providerDescriptor(provider: string | null | undefined): ConfigOptionDescriptor {
  return {
    id: PROVIDER_OPTION_ID,
    name: "Provider",
    category: "provider",
    current_value: provider ?? "",
    options: provider ? PROVIDERS : [{ value: "", name: "Host default" }, ...PROVIDERS],
  };
}

export function SessionConfigControls({
  configOptions,
  pendingConfigOption,
  onSetConfigOption,
  provider,
  providerPending,
  onSetProvider,
  providerLockedReason,
  modelDefault,
  authStatus,
  onPicked,
}: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const popoverId = useId();
  const menuLayout = useComposerMenuLayout(open, ref, popoverRef);
  const model = findByCategory(configOptions, "model");
  const effort = findByCategory(configOptions, "thought_level");
  const toggles = configOptions.filter(isModelConfigToggle);
  const pendingOf = (option: ConfigOptionDescriptor) =>
    pendingConfigOption?.configId === option.id ? pendingConfigOption.value : null;

  useOutsideDismiss(open, [ref], (e) => {
    setOpen(false);
    if (e.type === "keydown") triggerRef.current?.focus({ preventScroll: true });
  });

  if (!model && !effort && toggles.length === 0 && !onSetProvider)
    return <AuthStatusHint authStatus={authStatus ?? null} />;

  const providerOption = onSetProvider ? providerDescriptor(provider) : null;
  const on = toggles.filter((toggle) => toggle.current_value === "on").map((toggle) => toggle.name);
  const primary = currentName(model ?? effort ?? providerOption) ?? "Options";
  const rest = [model && effort ? currentName(effort) : null, ...on].filter((name) => !!name).join(" · ");
  const label = [primary, rest].filter(Boolean).join(" · ");
  const close = (keyboard: boolean) => {
    // Keyboard activation unmounts the focused element, so hand focus back before the menu goes away.
    if (keyboard) triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
    onPicked?.();
  };

  return (
    <div ref={ref} data-testid="session-config-controls" className="min-w-0 md:relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        title={label}
        aria-label={`Model settings: ${label}`}
        data-testid={model ? `config-option-${model.id}` : "session-config-trigger"}
        className={`${COMPOSER_BUTTON} max-w-full text-text-secondary hover:text-text-primary`}
      >
        <span className="truncate">
          {primary}
          {rest && <span className="hidden text-text-dim @lg/composer:inline"> · {rest}</span>}
        </span>
        <ChevronDown className="hidden size-3.5 shrink-0 opacity-60 @lg/composer:block" aria-hidden />
      </button>
      {open && (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label="Model settings"
          data-owns-escape="open"
          data-no-bare-shortcuts
          className={[
            `absolute right-0 z-30 w-80 overflow-y-auto overscroll-contain max-md:inset-x-0 max-md:w-auto ${MENU}`,
            menuLayout.className,
          ].join(" ")}
          style={menuLayout.style}
        >
          {model && (
            <ModelList
              option={model}
              pending={pendingOf(model)}
              onSelect={(value) => onSetConfigOption(model.id, value)}
              modelDefault={modelDefault}
              onDone={close}
            />
          )}
          {effort && (
            <EffortSegmented
              option={effort}
              pending={pendingOf(effort)}
              onSelect={(value) => onSetConfigOption(effort.id, value)}
            />
          )}
          {toggles.map((toggle) => (
            <ModelConfigToggle
              key={toggle.id}
              option={toggle}
              pending={pendingOf(toggle)}
              onSelect={(value) => onSetConfigOption(toggle.id, value)}
            />
          ))}
          {onSetProvider && providerOption && (
            <ProviderRow
              option={providerOption}
              pending={providerPending ?? null}
              onSelect={(value) => onSetProvider(value)}
              lockedReason={providerLockedReason ?? (providerPending ? "Switching…" : null)}
              onDone={close}
            />
          )}
          {authStatus && (
            <div
              className={`${SECTION} flex items-center px-3 py-1.5 max-md:py-3 max-md:text-[15px] md:text-body text-text-secondary`}
            >
              <span className="flex-1">Account</span>
              <AuthStatusHint authStatus={authStatus} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function currentName(option: ConfigOptionDescriptor | null | undefined): string | null {
  if (!option) return null;
  const current = option.options.find((o) => o.value === option.current_value) ?? option.options[0];
  return current?.name ?? option.current_value;
}

interface SubProps {
  option: ConfigOptionDescriptor;
  /** The value in flight for this option, if any. */
  pending: string | null;
  onSelect: (value: string) => void | Promise<void>;
}

function ModelList({
  option,
  pending,
  onSelect,
  modelDefault,
  onDone,
}: SubProps & { modelDefault?: ModelDefaultTarget | null; onDone: (keyboard: boolean) => void }) {
  const [query, setQuery] = useState("");
  const isCoarse = useIsCoarsePointer();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const currentOptionRef = useRef<HTMLButtonElement | null>(null);
  const searchable = option.options.length >= SEARCH_MIN_MODELS;
  const terms = query.trim().toLowerCase().split(/\s+/);
  const filteredOptions = option.options.filter((opt) => {
    const text = `${opt.name} ${opt.value}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    // Composition keys belong to the IME, not the menu; an Escape that ends one must not close it.
    if (isImeComposing(e)) {
      if (e.key === "Escape") e.stopPropagation();
      return;
    }
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]',
      ) ?? [],
    );
    const currentIndex = query.trim() ? -1 : items.findIndex((item) => item === currentOptionRef.current);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length === 0) return;
      const focusedIndex = items.findIndex((item) => item === document.activeElement);
      const index = focusedIndex < 0 ? currentIndex : focusedIndex;
      const next = e.key === "ArrowDown" ? (index + 1) % items.length : (index <= 0 ? items.length : index) - 1;
      items[next]?.focus({ preventScroll: true });
      items[next]?.scrollIntoView({ block: "nearest" });
    } else if ((e.key === "Home" || e.key === "End") && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      items.at(e.key === "Home" ? 0 : -1)?.focus();
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      // Only a model: with no match the default row would be the first item, and Enter would save it.
      const models = items.filter((item) => !item.hasAttribute("data-model-default"));
      const current = query.trim() ? -1 : models.findIndex((item) => item === currentOptionRef.current);
      models[Math.max(0, current)]?.click();
    }
  };

  useLayoutEffect(() => {
    if (!searchable) currentOptionRef.current?.focus({ preventScroll: true });
  }, [searchable]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const selected = currentOptionRef.current;
    if (query.trim() || !selected) {
      menu.scrollTop = 0;
      return;
    }
    const itemRect = selected.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    menu.scrollTop += itemRect.top - menuRect.top - (menu.clientHeight - itemRect.height) / 2;
  }, [query, option.current_value]);

  return (
    <div onKeyDown={onKeyDown}>
      <div className={MENU_HEADING}>{option.name}</div>
      {searchable && (
        <div className="px-2 pb-2">
          <input
            type="text"
            autoFocus={!isCoarse}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search models"
            placeholder="Search models..."
            className={INPUT}
          />
        </div>
      )}
      <div ref={menuRef} role="menu" aria-label={option.name} className={searchable ? "max-h-64 overflow-y-auto" : ""}>
        {filteredOptions.length === 0 && (
          <div role="status" className="px-3 py-2 text-[13px] md:text-body text-text-secondary">
            {query.trim() ? "No models match your search." : "No models available."}
          </div>
        )}
        {filteredOptions.map((opt) => {
          const isCurrent = opt.value === option.current_value;
          return (
            <OptionRow
              key={opt.value}
              ref={isCurrent ? currentOptionRef : undefined}
              role="menuitem"
              testId={`config-option-${option.id}-value-${opt.value}`}
              choice={opt}
              isCurrent={isCurrent}
              isPending={pending === opt.value}
              onPick={(keyboard) => {
                onDone(keyboard);
                if (!isCurrent) void onSelect(opt.value);
              }}
            />
          );
        })}
        {modelDefault && (
          <ModelDefaultItem
            // A new Session or Agent starts from loading, not the last one's default.
            key={`${modelDefault.sessionId}\0${modelDefault.agent}`}
            target={modelDefault}
            option={option}
            onDone={onDone}
          />
        )}
      </div>
    </div>
  );
}

const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

function ProviderRow({
  option,
  pending,
  onSelect,
  lockedReason,
  onDone,
}: SubProps & { lockedReason: string | null; onDone: (keyboard: boolean) => void }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  if (lockedReason && expanded) setExpanded(false);
  return (
    <div className={SECTION}>
      <button
        type="button"
        disabled={!!lockedReason}
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        onClick={() => setExpanded((v) => !v)}
        data-testid={`config-option-${option.id}`}
        className={MENU_ITEM}
      >
        <span className="flex-1 shrink-0">{option.name}</span>
        {!expanded && <span className="truncate text-meta text-text-dim">{lockedReason ?? currentName(option)}</span>}
        <ChevronDown className={`size-3.5 shrink-0 opacity-60 ${expanded ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {expanded && (
        <div ref={reveal} id={listId} role="group" aria-label={option.name}>
          {option.options.map((opt) => {
            const isCurrent = opt.value === option.current_value;
            return (
              <OptionRow
                key={opt.value}
                testId={`config-option-${option.id}-value-${opt.value}`}
                choice={opt}
                isCurrent={isCurrent}
                isPending={pending === opt.value}
                onPick={(keyboard) => {
                  onDone(keyboard);
                  if (!isCurrent) void onSelect(opt.value);
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

type DefaultState = { status: "loading" } | { status: "ready"; value: AgentModelDefault } | { status: "failed" };

/** Below the models: makes the picked model the Agent's default, or says the default is pinned. */
function ModelDefaultItem({
  target,
  option,
  onDone,
}: {
  target: ModelDefaultTarget;
  option: ConfigOptionDescriptor;
  onDone: (keyboard: boolean) => void;
}) {
  const { sessionId, agent, open } = target;
  const agentName = useAgentDisplayNames();
  const [state, setState] = useState<DefaultState>({ status: "loading" });
  useEffect(() => {
    let alive = true;
    loadSessionModelDefault(sessionId).then(
      (value) => alive && setState(value ? { status: "ready", value } : { status: "failed" }),
      () => alive && setState({ status: "failed" }),
    );
    return () => {
      alive = false;
    };
  }, [sessionId, agent]);
  // The Agent whose default changes, such as Cursor for an Agent detected as Cursor.
  const agentLabel = agentName(state.status === "ready" ? state.value.agent_key : agent);

  if (state.status === "failed") return null;

  if (state.status === "ready" && state.value.pinned) {
    return (
      <button
        type="button"
        role="menuitem"
        data-model-default
        onClick={(e) => {
          onDone(e.detail === 0);
          open();
        }}
        className={`${MENU_ITEM} ${FOOTER_ROW}`}
      >
        Pinned in Agent defaults ›
      </button>
    );
  }

  const picked = option.current_value;
  const checked = state.status === "ready" && state.value.model === picked;
  const inert = checked || state.status === "loading";
  const save = async () => {
    if (state.status !== "ready") return;
    const outcome = await saveAgentModelDefault(state.value.profile, state.value.agent_key, picked);
    if (outcome === "committed") {
      const name = option.options.find((o) => o.value === picked)?.name ?? picked;
      toastBus.handler?.infoAction(
        `${name} is now the default for new ${agentLabel} Sessions in Structured view`,
        "Agent defaults ›",
        open,
      );
    } else if (outcome === "pinned") {
      // Pinned since the menu opened; the next open shows the pinned link.
      toastBus.handler?.action(
        `${agentLabel}'s model is pinned in Agent defaults. Nothing was changed.`,
        "Agent defaults ›",
        open,
      );
    } else {
      toastBus.handler?.error(outcome === "rejected" ? REJECTED_ERROR : UNCERTAIN_ERROR);
    }
  };
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      data-model-default
      aria-label={`Default for new ${agentLabel} Sessions in Structured view`}
      title={`Default for new ${agentLabel} Sessions in Structured view`}
      aria-checked={checked}
      aria-disabled={inert || undefined}
      onClick={(e) => {
        if (inert) return;
        onDone(e.detail === 0);
        void save();
      }}
      className={`${inert ? MENU_ITEM.replace("text-text-secondary", "text-text-dim").replace("cursor-pointer", "cursor-default") : MENU_ITEM} ${FOOTER_ROW}`}
    >
      <span
        aria-hidden
        className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border text-[10px] md:text-meta font-bold ${
          checked ? "border-surface-600 bg-surface-700 text-text-secondary" : "border-text-dim"
        }`}
      >
        {checked ? "✓" : ""}
      </span>
      Default for new {agentLabel} Sessions
    </button>
  );
}

/** Shows the confirmed value; a rejected flip never shows as on. */
function ModelConfigToggle({ option, pending, onSelect }: SubProps) {
  const isOn = option.current_value === "on";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={option.name}
      aria-disabled={pending !== null || undefined}
      onClick={() => pending === null && void onSelect(isOn ? "off" : "on")}
      title={option.description ?? undefined}
      data-testid={`config-option-${option.id}`}
      className={`${MENU_ITEM} ${SECTION} aria-disabled:opacity-50`}
    >
      <span className="min-w-0 flex-1">{option.name}</span>
      <span
        aria-hidden
        className={`flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${isOn ? "justify-end bg-brand-600" : "bg-surface-600"}`}
      >
        <span className="size-3 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}

function EffortSegmented({ option, pending, onSelect }: SubProps) {
  return (
    <div className={`${SECTION} pb-2`}>
      <div className={MENU_HEADING}>{option.name}</div>
      <div
        role="radiogroup"
        aria-label={option.name}
        data-testid={`config-option-${option.id}`}
        className="flex flex-wrap gap-1 px-2"
      >
        {option.options.map((opt) => {
          const isCurrent = opt.value === option.current_value;
          const isPending = pending === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isCurrent}
              aria-disabled={isPending || undefined}
              onClick={() => {
                if (!isCurrent && !isPending) void onSelect(opt.value);
              }}
              title={opt.description ?? undefined}
              data-testid={`config-option-${option.id}-value-${opt.value}`}
              className={[
                "h-7 max-md:h-11 cursor-pointer rounded-lg px-2.5 text-meta font-medium transition-colors",
                "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
                isCurrent
                  ? "bg-surface-600 text-text-primary"
                  : "text-text-secondary hover:bg-surface-700/60 hover:text-text-primary",
              ].join(" ")}
            >
              {opt.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface NoticeProps {
  failure: AcpState["configOptionSwitchFailed"];
  configOptions: AcpState["configOptions"];
  onDismiss: () => void;
}

/** The adapter rejected a config change; the reducer clears this once a snapshot confirms the value. */
export function ConfigOptionSwitchFailedNotice({ failure, configOptions, onDismiss }: NoticeProps) {
  if (!failure) return null;
  const config = configOptions.find((c) => c.id === failure.configId);
  const optionLabel = config?.options.find((o) => o.value === failure.value)?.name ?? failure.value;
  const configLabel = config?.name ?? failure.configId;
  return (
    <div
      data-testid="config-option-switch-failed-notice"
      role="status"
      className="flex items-start gap-3 rounded-md border border-amber-700/60 bg-amber-900/30 px-3 py-2 text-[12px] md:text-meta text-amber-100"
    >
      <div className="flex-1">
        <div className="font-medium">
          {configLabel} could not switch to {optionLabel}
        </div>
        <div className="text-[11px] md:text-meta text-amber-200/80">{failure.reason}</div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notice"
        className="rounded px-1.5 py-0.5 text-amber-100 hover:bg-amber-700/30"
      >
        Dismiss
      </button>
    </div>
  );
}
