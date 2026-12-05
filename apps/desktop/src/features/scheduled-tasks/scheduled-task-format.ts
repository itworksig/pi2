import type { ScheduledTaskRecord, ScheduledTaskSchedule } from "../../../contracts/desktop-state";
import { formatScheduledTaskRowMeta } from "../../../contracts/scheduled-tasks";
import type { AppLocale, Translate } from "../../i18n";

const WEEKDAY_REFERENCE_UTC = Date.UTC(2024, 0, 7); // 2024-01-07 is a Sunday.
const DAY_MS = 24 * 60 * 60 * 1000;

/** Short weekday names in locale order (Sunday first), the way `schedule.days` indexes. */
function weekdayShortNames(locale: AppLocale): readonly string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, index) =>
    format.format(new Date(WEEKDAY_REFERENCE_UTC + index * DAY_MS)),
  );
}

function clockTime(hour: number, minute: number, locale: AppLocale): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2024, 0, 1, hour, minute)));
}

function joinList(items: readonly string[], locale: AppLocale): string {
  return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format([...items]);
}

function localizeRecurrence(
  schedule: ScheduledTaskSchedule,
  t: Translate,
  locale: AppLocale,
): string {
  if (schedule.kind === "once") {
    const at = Date.parse(schedule.at);
    if (Number.isNaN(at)) {
      return t("scheduled.meta.once");
    }
    const date = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(at));
    return t("scheduled.meta.onceAt", { date });
  }
  if (schedule.kind === "interval") {
    const minutes = Math.round(schedule.everyMs / 60_000);
    if (minutes % (24 * 60) === 0) {
      const days = minutes / (24 * 60);
      return days === 1
        ? t("scheduled.meta.everyDay")
        : t("scheduled.meta.everyDays", { count: days });
    }
    if (minutes % 60 === 0) {
      const hours = minutes / 60;
      return hours === 1
        ? t("scheduled.meta.everyHour")
        : t("scheduled.meta.everyHours", { count: hours });
    }
    return minutes === 1
      ? t("scheduled.meta.everyMinute")
      : t("scheduled.meta.everyMinutes", { count: minutes });
  }
  const time = clockTime(schedule.hour, schedule.minute, locale);
  if (schedule.kind === "daily") {
    return t("scheduled.meta.dailyAt", { time });
  }
  const names = weekdayShortNames(locale);
  const days = [...schedule.days]
    .sort((left, right) => left - right)
    .map((day) => names[day] ?? "");
  return t("scheduled.meta.weeklyAt", { days: joinList(days, locale), time });
}

function localizeNextRun(nextRunAt: string, t: Translate, now: Date): string {
  const timestamp = Date.parse(nextRunAt);
  if (Number.isNaN(timestamp)) {
    return "";
  }
  const diffMs = timestamp - now.getTime();
  if (diffMs <= 0) {
    return t("scheduled.meta.dueNow");
  }
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) {
    return t("scheduled.meta.nextUnderMinute");
  }
  if (minutes < 60) {
    return t("scheduled.meta.nextMinutes", { count: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t("scheduled.meta.nextHours", { count: hours });
  }
  return t("scheduled.meta.nextDays", { count: Math.floor(hours / 24) });
}

/**
 * The row's schedule summary in the active language. English stays authored once
 * in `contracts/scheduled-tasks.ts` (kept identical for its unit tests and the
 * English-pinned end-to-end lane); other locales format with `Intl` and `t`.
 */
export function formatScheduledTaskRowMetaForLocale(
  task: ScheduledTaskRecord,
  t: Translate,
  locale: AppLocale,
  now = new Date(),
): string {
  if (locale === "en") {
    return formatScheduledTaskRowMeta(task, now);
  }
  const recurrence = localizeRecurrence(task.schedule, t, locale);
  if (task.status === "completed") {
    return recurrence;
  }
  if (task.status === "paused") {
    return `${recurrence} · ${t("scheduled.meta.paused")}`;
  }
  if (!task.nextRunAt) {
    return recurrence;
  }
  return `${recurrence} · ${localizeNextRun(task.nextRunAt, t, now)}`;
}
