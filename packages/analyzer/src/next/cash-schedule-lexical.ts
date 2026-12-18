/** Shared roles of the existing explicit, hypothetical cash schedule.
 * These are not names of import, observation or payment commands. */
export const cashScheduleLexical = {
  titles: ['кассовый план', 'платежный календарь', 'обязательные платежи по известным датам'],
  fields: { initialRubles: 'начальная сумма', asOf: 'начиная с', through: 'по дату', events: 'события' },
  eventKinds: { 'доход': 'income', 'расход': 'expense' },
} as const;
