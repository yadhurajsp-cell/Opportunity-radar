/** All IANA time zones the runtime knows, with the common Indian one first. */
export function listTimezones(): string[] {
  const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];
  // Node lists India as Asia/Calcutta; Asia/Kolkata is the current name and is accepted too.
  const preferred = "Asia/Kolkata";
  return [preferred, ...all.filter((tz) => tz !== preferred)];
}
