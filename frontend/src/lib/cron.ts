// A cron expression is a machine's way of saying when. Nobody reads five
// asterisks as "every five minutes" — they give up. This turns the shapes
// people actually use into a sentence, and admits when it cannot.

const DAYS = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
];

function hourMinute(hour: string, minute: string): string | null {
  if (!/^\d{1,2}$/.test(hour) || !/^\d{1,2}$/.test(minute)) return null;
  const h = Number(hour);
  const m = Number(minute);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")} h ${String(m).padStart(2, "0")}`;
}

/** "toutes les 5 minutes", "chaque jour à 09 h 00", or null when unsure. */
export function describeCron(expression: string | null | undefined): string | null {
  if (!expression) return null;
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;

  const everyMinutes = /^\*\/(\d{1,2})$/.exec(minute);
  if (everyMinutes && hour === "*" && dayOfMonth === "*" && month === "*" && dayOfWeek === "*") {
    const n = Number(everyMinutes[1]);
    return n === 1 ? "toutes les minutes" : `toutes les ${n} minutes`;
  }

  if (minute === "0" && hour === "*" && dayOfMonth === "*" && month === "*" && dayOfWeek === "*") {
    return "chaque heure, à l'heure pile";
  }

  const at = hourMinute(hour, minute);
  if (!at) return null;

  if (dayOfMonth === "*" && month === "*" && dayOfWeek === "*") {
    return `chaque jour à ${at}`;
  }

  if (dayOfMonth === "*" && month === "*" && /^[0-6]$/.test(dayOfWeek)) {
    return `chaque ${DAYS[Number(dayOfWeek)]} à ${at}`;
  }

  if (/^\d{1,2}$/.test(dayOfMonth) && month === "*" && dayOfWeek === "*") {
    return `le ${dayOfMonth} de chaque mois à ${at}`;
  }

  if (dayOfMonth === "*" && month === "*" && /^[0-6](,[0-6])+$/.test(dayOfWeek)) {
    const days = dayOfWeek.split(",").map((d) => DAYS[Number(d)]);
    return `${days.join(" et ")} à ${at}`;
  }

  return null;
}

/** What to put in the empty field: three shapes that cover most needs. */
export const CRON_EXAMPLES: { label: string; value: string }[] = [
  { label: "toutes les 5 minutes", value: "*/5 * * * *" },
  { label: "chaque jour à 9 h", value: "0 9 * * *" },
  { label: "chaque lundi à 8 h 30", value: "30 8 * * 1" },
];
