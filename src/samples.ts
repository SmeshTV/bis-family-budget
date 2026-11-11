/*
 * Sample statements for the bank import screen (Ikmat Samal).
 *
 * Three synthetic files, one per format the parser knows, plus one plain CSV.
 * They are not real customer data: the names are the ones the app already uses
 * and the amounts are made up, so the demo can be shown in class without
 * exposing anybody's card. The same text is stored under docs/fixtures/ so the
 * import can be tested outside the browser.
 *
 * The Kaspi file deliberately contains the same receipt twice. Uploading it
 * once adds one movement, and the second copy is reported as a duplicate
 * before anything is written.
 */

/**
 * Kaspi Gold export: title row, comma separated, quoted signed amounts.
 *
 * The Magnum receipt is printed twice on 02.11 with two different running
 * totals: that is what a double card write looks like in a real statement, and
 * it is the case the duplicate detector has to catch before anything is saved.
 */
export const KASPI_CSV = [
  "Отчет по карте Kaspi Gold,4026 1234 5678 9012",
  "Дата,Описание,Номер карты,Категория,Сумма,Итог",
  '02.11.2026,Магнум Cash&Market,****9012,Продукты,"-23 480,00","412 500,00"',
  '02.11.2026,Магнум Cash&Market,****9012,Продукты,"-23 480,00","389 020,00"',
  '03.11.2026,Yandex Taxi,****9012,Транспорт,"-1 800,00","387 220,00"',
  '05.11.2026,Суhари,****9012,Продукты,"-9 250,00","377 970,00"',
  '07.11.2026,Kcell,****9012,Связь,"-3 500,00","374 470,00"',
  '08.11.2026,Аптека Плюс,****9012,Здоровье,"-6 120,00","368 350,00"',
  '10.11.2026,Зачисление зарплаты,****9012,Доход,"520 000,00","888 350,00"',
  '12.11.2026,KBTU обучение,****9012,Образование,"-85 000,00","803 350,00"',
  '14.11.2026,Кафе Green Light,****9012,Развлечения,"-12 400,00","790 950,00"',
  '17.11.2026,Gazprom Neft бензин,****9012,Транспорт,"-15 000,00","775 950,00"',
  '19.11.2026,Netflix подписка,****9012,Развлечения,"-5 900,00","770 050,00"',
].join("\n");

/** Halyk Bank statement: semicolons and two separate debit/credit columns. */
export const HALYK_CSV = [
  "Halyk Bank,выписка по счёту HK0123456789",
  "Дата операции;Описание;Дебет;Кредит;Баланс",
  "01.10.2026;Комунальные услуги;41 200;;1 208 800",
  "04.10.2026;Магнум Cash&Market;31 640;;1 177 160",
  "06.10.2026;Перевод на счёт другого банка;35 000;;1 142 160",
  "09.10.2026;Зачисление пенсии;;125 000;1 267 160",
  "12.10.2026;Аптека Emas;8 900;;1 258 260",
  "15.10.2026;Clothing store Zara;26 400;;1 231 860",
  "18.10.2026;Stomatology Dent;45 000;;1 186 860",
  "21.10.2026;Internet Intelex;4 990;;1 181 870",
  "25.10.2026;Пособие на ребёнка;;60 000;1 241 870",
  "27.10.2026;Магнум Cash&Market;18 730;;1 223 140",
  "29.10.2026;Книжный магазин Бабка;11 300;;1 211 840",
  "31.10.2026;Проездная карта Almaty card;4 000;;1 207 840",
].join("\n");

/** Freedom Finance export: English headers, one signed amount column. */
export const FREEDOM_CSV = [
  "Freedom Finance KZ, account statement",
  "Trade Date,Description,Amount,Currency,Instrument",
  "2026-10-02,Dividend payment,18 400.00,KZT,",
  "2026-10-05,Commission for brokerage,1 500.00,KZT,",
  "2026-10-09,Course of English language,45 000.00,KZT,",
  "2026-10-14,Transfer to Kaspi,60 000.00,KZT,",
  "2026-10-21,Subscription Spotify,3 290.00,KZT,",
  "2026-10-27,Salary from employer,310 000.00,KZT,",
].join("\n");

/** Anything else: a plain generic file with no bank name and one amount column. */
export const GENERIC_CSV = [
  "date,description,amount",
  "2026-11-01,Groceries at Magnum,18 900",
  "2026-11-03,Transport card top up,5 000",
  "2026-11-06,Health clinic analysis,14 200",
  "2026-11-08,Unknown merchant 5211,7 777",
].join("\n");

export const SAMPLE_STATEMENTS: Array<{ id: string; label: string; text: string }> = [
  { id: "kaspi", label: "Kaspi Gold", text: KASPI_CSV },
  { id: "halyk", label: "Halyk Bank", text: HALYK_CSV },
  { id: "freedom", label: "Freedom Finance", text: FREEDOM_CSV },
  { id: "generic", label: "Plain CSV", text: GENERIC_CSV },
];
