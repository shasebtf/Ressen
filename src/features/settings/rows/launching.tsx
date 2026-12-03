import { useEffect, useId, useState } from "react";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, asError, events, type InstallProgress, type RobloxClient } from "../../../api";
import { qk, useAccounts, useMultiStatus } from "../../../data";
import { fmtDate, t } from "../../../i18n";
import { Skeleton } from "../../../ui/Bits";
import { Button } from "../../../ui/Button";
import { NumberField, Switch } from "../../../ui/controls";
import { Checkbox, Field, Select } from "../../../ui/Field";
import { Meter } from "../../../ui/Meter";
import { Morph, Swap } from "../../../ui/motion";
import { Popover, useAnchor } from "../../../ui/Popover";
import { StatusPill, type Tone } from "../../../ui/Status";
import { friendly, toast } from "../../../ui/Toast";
import { MultiNotice, useMultiToggle } from "../../launch/MultiNotice";
import { useNow } from "../../launch/Running";
import { useRow } from "../kit/rowError";
import { SettingRow } from "../kit/SettingRow";
import { EMPTY_DRAFT, draftFor, resolveTarget, type Draft } from "../../launch/target";
import { TargetField } from "../../launch/TargetField";

/** Multi-instance goes through its own command; the first time on, Roblox's stance is shown first.
 * While it is on but held up, the notice under the row has the way out. */
function MultiSwitch() {
  const { ctx, describedBy, setError } = useRow();
  const multi = useMultiStatus().data;
  // A failed switch is told at the row, as every other write here.
  const { toggle, dialog } = useMultiToggle(() => setError(null), (e) => setError(friendly(asError(e))));
  return (
    <>
      <Switch label={t("settings.multi")} checked={multi?.enabled ?? ctx.s.multiInstance} onChange={toggle} describedBy={describedBy} />
      {dialog}
    </>
  );
}

/** "[3] tries in [10] min": the crash breaker's two numbers. */
function BreakerFields() {
  const { entry, ctx, write, setError, describedBy } = useRow();
  return (
    <span className="flex flex-wrap items-center gap-3">
      <NumberField
        name={`${t(entry.label)}, ${t("settings.unit.relaunches")}`}
        unit={t("settings.unit.relaunches")}
        short={t("settings.unit.tries")}
        min={1}
        max={20}
        value={ctx.s.breakerMax}
        onCommit={(breakerMax) => void write({ breakerMax })}
        onInvalid={setError}
        describedBy={describedBy}
      />
      <NumberField
        label={t("settings.breakerIn")}
        unit={t("settings.unit.minutes")}
        short={t("settings.unit.min")}
        min={1}
        max={240}
        value={ctx.s.breakerWindowMin}
        onCommit={(breakerWindowMin) => void write({ breakerWindowMin })}
        onInvalid={setError}
        describedBy={describedBy}
      />
    </span>
  );
}

const SHUTDOWN_PRESETS = [30, 60, 120, 240, 480];
const SYSTEM_RESTART_MAX_DAYS = Math.floor(0xffff_ffff / 24) - 1;
const clock = (ms: number) => fmtDate(ms, { hour: "2-digit", minute: "2-digit" });

/** "1 h 05 min" style, for what is left. */
function duration(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? t("settings.durHours", { h, m: pad(m) }) : m ? t("settings.durMinutes", { m, s: pad(s) }) : t("settings.durSeconds", { s });
}

/** The next time the clock shows `hhmm` ("21:30"), as Unix ms. */
function nextAt(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const at = new Date();
  at.setHours(h, m, 0, 0);
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
  return at.getTime();
}

/** Ticks each second, digits only (no tween). */
function Countdown({ at }: { at: number }) {
  const now = useNow(1000);
  return (
    <span className="mono text-[13px]" role="timer">
      {t("settings.shutdownIn", { left: duration(Math.max(0, (at - now) / 1000)), time: clock(at) })}
    </span>
  );
}

/** Windows' own shutdown timer: Schedule… (a preset or a time, closing the clients first or not),
 * then a countdown and Cancel. "Close clients first" is a choice for this timer only: not saved. */
function ShutdownControls({ status, closeClients, setCloseClients }: {
  status: UseQueryResult<number | null>;
  closeClients: boolean;
  setCloseClients: (v: boolean) => void;
}) {
  const row = useRow();
  const qc = useQueryClient();
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const anchor = useAnchor();
  const pop = useId();
  const run = (p: Promise<number | null>, done: (at: number | null) => string) => {
    setBusy(true);
    row.setError(null);
    p.then(
      (at) => {
        qc.setQueryData(qk.shutdown, at);
        toast(done(at));
      },
      row.fail,
    ).finally(() => {
      // Closed either way: a refusal shows at the row, which the popover would cover.
      document.getElementById(pop)?.hidePopover();
      setBusy(false);
      // Refused too: the button that had the focus was disabled meanwhile, or swapped out.
      row.refocus(qc.getQueryData(qk.shutdown) == null ? "[popovertarget]" : "[data-cancel]");
    });
  };
  const schedule = (when: { atMs?: number; inSecs?: number }) => run(api.shutdownSchedule(when, closeClients), (at) => t("settings.shutdownAt", { time: clock(at ?? 0) }));

  if (status.isError) return <Button size="md" onClick={() => void status.refetch()}>{t("common.tryAgain")}</Button>;
  if (status.data === undefined) return <Skeleton width={104} height={34} radius={999} />;
  const at = status.data;
  return (
    <Morph innerClassName="gap-3">
      <Swap k={at === null ? "idle" : "set"}>
        {at === null ? (
          <>
            <Button size="md" popoverTarget={pop} style={anchor.style} aria-haspopup="dialog" aria-expanded={open} disabled={busy}>
              {t("settings.shutdownSchedule")}
            </Button>
            <Popover id={pop} anchor={anchor.name} placement="below-end" role="dialog" label={t("settings.shutdown")} onToggle={(on) => {
                setOpen(on);
                // Into the dialog, on its first preset.
                if (on) requestAnimationFrame(() => document.getElementById(pop)?.querySelector<HTMLElement>("button:not(:disabled)")?.focus());
              }} className="w-[296px]">
              <div className="flex flex-col gap-4 p-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {SHUTDOWN_PRESETS.map((m) => (
                    <Button key={m} size="sm" className="mono" disabled={busy} onClick={() => schedule({ inSecs: m * 60 })}>
                      {m < 60 ? t("settings.minutesShort", { n: m }) : t("settings.hoursShort", { n: m / 60 })}
                    </Button>
                  ))}
                </div>
                <Field label={t("settings.shutdownAtLabel")}>
                  {({ id }) => (
                    <span className="flex items-center gap-2">
                      <input id={id} className="field mono flex-1 min-w-0" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                      <Button size="sm" disabled={busy || !time} onClick={() => schedule({ atMs: nextAt(time) })}>
                        {t("settings.atThisTime")}
                      </Button>
                    </span>
                  )}
                </Field>
                <Checkbox checked={closeClients} onChange={setCloseClients} label={t("settings.closeClientsFirst")} />
              </div>
            </Popover>
          </>
        ) : (
          <>
            <Countdown at={at} />
            <Button size="md" busy={busy} disabled={busy} data-cancel onClick={() => run(api.shutdownCancel(), () => t("settings.shutdownOff"))}>
              {t("common.cancel")}
            </Button>
          </>
        )}
      </Swap>
    </Morph>
  );
}

export function ShutdownRow() {
  const [closeClients, setCloseClients] = useState(true);
  const status = useQuery({ queryKey: qk.shutdown, queryFn: api.shutdownStatus, staleTime: 0 });
  return (
    <SettingRow
      id="shutdown"
      detail={status.isError && <span className="alert">{friendly(asError(status.error))}</span>}
      more={<p>{t(closeClients ? "settings.shutdownHintClose" : "settings.shutdownHint")}</p>}
    >
      <ShutdownControls status={status} closeClients={closeClients} setCloseClients={setCloseClients} />
    </SettingRow>
  );
}

const ROBLOX_DOWNLOAD = "https://www.roblox.com/download";

function pill(c: RobloxClient): [Tone, string] {
  if (!c.path) return ["attention", t("settings.clientNotInstalled")];
  if (c.bootstrapper) return ["info", t("settings.clientBootstrapper")];
  return c.outdated ? ["attention", t("settings.clientOutdatedBadge")] : ["ok", t("settings.clientDetected")];
}

/** The installed version against Roblox's latest; none for a bootstrapper, which updates itself. */
function version(c: RobloxClient) {
  if (!c.path || c.bootstrapper) return null;
  if (c.outdated && c.latest) return t("settings.clientOutdated", { version: c.version ?? t("settings.versionUnknown"), latest: c.latest });
  return c.latest && c.version === c.latest ? t("settings.clientLatest", { version: c.version }) : (c.version ?? t("settings.versionUnknown"));
}

function installStep(p: InstallProgress | null) {
  switch (p?.stage) {
    case "downloading":
      return t("settings.installDownloading", { percent: p.percent });
    case "verifying":
      return t("settings.installVerifying");
    case "installing":
      return t("settings.installRunning");
    default:
      return null;
  }
}

/** Install, Update or Reinstall Roblox: a filling bar while it downloads, a running one while it is
 * checked and installed. A failure says why and offers roblox.com/download instead. */
function Install({ client }: { client: RobloxClient }) {
  const row = useRow();
  const qc = useQueryClient();
  const [progress, setProgress] = useState<InstallProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const un = events.onRobloxInstall(setProgress);
    return () => void un.then((f) => f());
  }, []);
  const step = installStep(progress);

  async function install() {
    setBusy(true);
    setFailed(false);
    row.setError(null);
    row.setResult(null);
    try {
      const c = await api.robloxInstall();
      qc.setQueryData(qk.client, c);
      row.setResult(c.version ? t("settings.robloxInstalledVersion", { version: c.version }) : t("settings.robloxInstalled"));
    } catch (e) {
      setFailed(true);
      row.fail(e);
    } finally {
      setBusy(false);
      row.refocus();
    }
  }

  return (
    <Morph innerClassName="gap-2">
      <Swap k={step ? "busy" : "idle"}>
        {step ? (
          <span role="status" className="flex items-center gap-3 text-[13px] text-fg-2">
            {progress?.stage === "downloading" ? <Meter value={progress.percent} label={t("settings.installDownloadingStage")} className="w-28" /> : <span aria-hidden="true" className="live-bar w-28" />}
            {/* Heard once per stage; the meter carries the percent. */}
            <span aria-hidden="true">{step}</span>
            <span className="sr-only">{progress?.stage === "downloading" ? t("settings.installDownloadingStage") : step}</span>
          </span>
        ) : (
          <>
            {failed && (
              <Button size="md" variant="ghost" iconEnd="external" onClick={() => openUrl(ROBLOX_DOWNLOAD).catch(row.fail)}>
                roblox.com/download
              </Button>
            )}
            <Button size="md" variant={client.path ? "secondary" : "primary"} disabled={busy} aria-describedby={row.describedBy} onClick={() => void install()}>
              {!client.path ? t("settings.installRoblox") : client.outdated ? t("settings.updateRoblox") : t("settings.reinstallRoblox")}
            </Button>
          </>
        )}
      </Swap>
    </Morph>
  );
}

/** Who opens Roblox's links: Roblox, a bootstrapper installed, or Ressen; Ressen launches through
 * it. Its own command (it changes Windows' link handler); the client card below follows it. */
function LauncherControl() {
  const { describedBy, setError } = useRow();
  const qc = useQueryClient();
  // Asked again each time: a bootstrapper may have been installed or taken the links meanwhile.
  const list = useQuery({ queryKey: qk.launchers, queryFn: api.robloxLaunchers, staleTime: 0 });
  const [busy, setBusy] = useState(false);
  if (list.isError) return <Button size="md" onClick={() => void list.refetch()}>{t("common.tryAgain")}</Button>;
  if (!list.data) return <Skeleton width={160} height={34} radius={10} />;
  const current = list.data.find((l) => l.current)?.path ?? "";
  const pick = (path: string) => {
    setBusy(true);
    setError(null);
    api
      .robloxLauncherSet(path)
      .then(
        (next) => {
          qc.setQueryData(qk.launchers, next);
          void qc.invalidateQueries({ queryKey: qk.client });
        },
        (e) => setError(friendly(asError(e))),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Select
      aria-label={t("settings.defaultLauncher")}
      aria-describedby={describedBy}
      disabled={busy}
      value={current}
      onChange={pick}
      options={[...(current ? [] : [{ value: "", label: t("settings.defaultLauncherNone") }]), ...list.data.map((l) => ({ value: l.path, label: l.name }))]}
    />
  );
}

export function LauncherRow() {
  return (
    <SettingRow id="defaultLauncher">
      <LauncherControl />
    </SettingRow>
  );
}

/** The client Ressen starts: what it is (pill and version, under the group's "Roblox client"
 * heading), where it is, and Install or Update (never over a bootstrapper, as the pill says). */
export function ClientCard() {
  // Asked again each time: Roblox may have been installed meanwhile.
  const client = useQuery({ queryKey: qk.client, queryFn: api.robloxClient, staleTime: 0 });
  const c = client.data;
  const [tone, word] = c ? pill(c) : (["neutral", ""] as const);
  const v = c && version(c);
  return (
    <SettingRow
      id="client"
      title={
        c ? (
          <Swap k={word}>
            <StatusPill tone={tone} label={word} />
          </Swap>
        ) : client.isError ? undefined : (
          <Skeleton width={112} height={22} radius={999} />
        )
      }
      detail={
        client.isError ? (
          <span className="alert">{friendly(asError(client.error))}</span>
        ) : c?.path ? (
          <>
            {v && <span className="mono block truncate text-fg-2">{v}</span>}
            <span className="mono block truncate selectable" title={c.path}>{c.path}</span>
          </>
        ) : (
          c && t("settings.robloxMissing")
        )
      }
    >
      {client.isError ? <Button size="md" onClick={() => void client.refetch()}>{t("common.tryAgain")}</Button> : c && !c.bootstrapper && <Install client={c} />}
    </SettingRow>
  );
}

export function MultiRow() {
  return (
    <SettingRow id="multi" below={<MultiNotice wanted={false} className="mt-3" />}>
      <MultiSwitch />
    </SettingRow>
  );
}

export function BreakerRow() {
  return (
    <SettingRow id="breaker">
      <BreakerFields />
    </SettingRow>
  );
}

function AutoRestartSystemControl() {
  const { ctx, write } = useRow();
  return (
    <Switch
      label={t("settings.autoRestartSystem")}
      checked={ctx.s.autoRestartSystem}
      onChange={(autoRestartSystem) => void write({ autoRestartSystem })}
    />
  );
}

function AutoRestartSystemDetails() {
  const { ctx, write, fail, setError } = useRow();
  const accounts = useAccounts();
  const [draft, setDraft] = useState<Draft>(() => ctx.s.autoRestartTarget ? draftFor(ctx.s.autoRestartTarget) : EMPTY_DRAFT);

  useEffect(() => {
    setDraft(ctx.s.autoRestartTarget ? draftFor(ctx.s.autoRestartTarget) : EMPTY_DRAFT);
  }, [ctx.s.autoRestartTarget]);

  const selected = new Set(ctx.s.autoRestartAccountIds);
  const saveTarget = async () => {
    setError(null);
    try {
      const target = await resolveTarget(draft, setDraft);
      if (await write({ autoRestartTarget: target })) setDraft(draftFor(target));
    } catch (e) {
      fail(e);
    }
  };

  if (!ctx.s.autoRestartSystem) return null;

  return (
    <div className="set-subs-pad">
      <div className="set-subs flex flex-col gap-3">
        <Field label={t("settings.autoRestartHours")}>
          {() => {
            const days = Math.floor(ctx.s.autoRestartHours / 24);
            const hours = ctx.s.autoRestartHours % 24;
            const saveHours = (nextDays: number, nextHours: number) =>
              void write({ autoRestartHours: nextDays * 24 + nextHours });
            return (
              <span className="flex flex-wrap items-center gap-3">
                <NumberField
                  name={`${t("settings.autoRestartHours")}, ${t("settings.unit.days")}`}
                  unit={t("settings.unit.days")}
                  short="d"
                  min={0}
                  max={SYSTEM_RESTART_MAX_DAYS}
                  value={days}
                  onCommit={(nextDays) => saveHours(nextDays, hours)}
                />
                <NumberField
                  name={`${t("settings.autoRestartHours")}, ${t("settings.unit.hours")}`}
                  unit={t("settings.unit.hours")}
                  short={t("settings.unit.h")}
                  min={0}
                  max={23}
                  value={hours}
                  onCommit={(nextHours) => saveHours(days, nextHours)}
                />
                <NumberField
                  name={`${t("settings.autoRestartHours")}, ${t("settings.unit.minutes")}`}
                  unit={t("settings.unit.minutes")}
                  short={t("settings.unit.min")}
                  min={0}
                  max={59}
                  value={ctx.s.autoRestartMinutes}
                  onCommit={(autoRestartMinutes) => void write({ autoRestartMinutes })}
                />
              </span>
            );
          }}
        </Field>
        <Checkbox
          checked={ctx.s.autoRestartPlayAfterBoot}
          onChange={(autoRestartPlayAfterBoot) => void write({ autoRestartPlayAfterBoot })}
          label={t("settings.autoRestartPlay")}
        />
        {ctx.s.autoRestartPlayAfterBoot && (
          <div className="flex flex-col gap-3">
            <Field label={t("settings.autoRestartAccounts")}>
              {() => (
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {accounts.data?.map((account) => (
                    <Checkbox
                      key={account.id}
                      checked={selected.has(account.id)}
                      onChange={(checked) => {
                        const ids = ctx.s.autoRestartAccountIds.filter((id) => id !== account.id);
                        if (checked) ids.push(account.id);
                        void write({ autoRestartAccountIds: ids });
                      }}
                      label={account.alias || account.displayName || account.username}
                    />
                  ))}
                  {accounts.isError && <Button size="sm" onClick={() => void accounts.refetch()}>{t("common.tryAgain")}</Button>}
                </div>
              )}
            </Field>
            <TargetField
              id="auto-restart-target"
              draft={draft}
              setDraft={setDraft}
              action={draft.text.trim() ? <Button size="sm" onClick={() => void saveTarget()}>{t("common.save")}</Button> : undefined}
            />
            <NumberField
              label={t("settings.autoRestartWait")}
              unit={t("settings.unit.seconds")}
              short={t("settings.unit.s")}
              min={1}
              max={60}
              value={ctx.s.autoRestartPlayDelayS}
              onCommit={(autoRestartPlayDelayS) => void write({ autoRestartPlayDelayS })}
              onInvalid={setError}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function AutoRestartSystemRow() {
  return (
    <SettingRow
      id="autoRestartSystem"
      detail={t("settings.autoRestartSystemWarning")}
      below={<AutoRestartSystemDetails />}
    >
      <AutoRestartSystemControl />
    </SettingRow>
  );
}
