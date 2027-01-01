const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31536000], ["month", 2592000], ["week", 604800],
  ["day", 86400], ["hour", 3600], ["minute", 60],
];
const relative = new Intl.RelativeTimeFormat("en", { numeric: "always" });

// "3 hours ago", with the exact date and time shown on hover.
export default function TimeAgo({ date }: { date: string }) {
  const seconds = (Date.now() - Date.parse(date)) / 1000;
  const unit = units.find(([, size]) => seconds >= size);
  const exact = new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
  });
  return (
    <time dateTime={date} title={exact}>
      {unit ? relative.format(-Math.floor(seconds / unit[1]), unit[0]) : "just now"}
    </time>
  );
}
