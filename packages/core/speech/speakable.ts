// Words for the ear. "200 g" is read as "200 grams", and marks that mean nothing aloud are dropped. English only.
const units: [RegExp, string, string][] = [
  [/kg/, "kilogram", "kilograms"],
  [/g|gr/, "gram", "grams"],
  [/ml/, "millilitre", "millilitres"],
  [/l/, "litre", "litres"],
  [/tbsp|tbs/, "tablespoon", "tablespoons"],
  [/tsp/, "teaspoon", "teaspoons"],
  [/oz/, "ounce", "ounces"],
  [/lbs?/, "pound", "pounds"],
  [/mins?/, "minute", "minutes"],
  [/hrs?/, "hour", "hours"],
  [/secs?/, "second", "seconds"],
  [/cm/, "centimetre", "centimetres"],
];
const parts: Record<string, string> = {
  "½": "half",
  "¼": "a quarter",
  "¾": "three quarters",
  "⅓": "a third",
  "⅔": "two thirds",
  "⅛": "an eighth",
  "1/2": "half",
  "1/4": "a quarter",
  "3/4": "three quarters",
  "1/3": "a third",
  "2/3": "two thirds",
};

export function speakable(text: string): string {
  let out = text
    .replace(/[*_~]|[`#>|]/g, " ")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/https?:\/\/\S+/g, "the link");
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*(?:-|–|—)\s*(\d+)/g, "$1 to $2");
  out = out
    .replace(/\s*°\s*C\b/g, " degrees Celsius")
    .replace(/\s*°\s*F\b/g, " degrees Fahrenheit")
    .replace(/\s*°/g, " degrees");
  out = out
    .replace(
      /(\d+)\s*(½|¼|¾|⅓|⅔|⅛)/g,
      (_, whole, part) => `${whole} and ${parts[part] === "half" ? "a half" : parts[part]}`
    )
    .replace(
      /(\d+) (1\/2|1\/4|3\/4|1\/3|2\/3)(?!\d)/g,
      (_, whole, part) => `${whole} and ${parts[part] === "half" ? "a half" : parts[part]}`
    )
    .replace(/[½¼¾⅓⅔⅛]/g, (part) => parts[part] ?? part)
    .replace(/(?<![\d/])(1\/2|1\/4|3\/4|1\/3|2\/3)(?![\d/])/g, (part) => parts[part] ?? part);
  for (const [short, one, many] of units) {
    out = out.replace(
      new RegExp(
        `(\\d+(?:[.,]\\d+)?|half|quarters?|third|thirds|eighth)\\s*(?:${short.source})\\b\\.?(?=[\\s,;:)!?]|$)`,
        "gi"
      ),
      (_, amount, at, all) =>
        `${amount} ${amount === "1" || (/^[a-z]/i.test(amount) && !/ and (?:an? |two |three )?$/.test(all.slice(0, at))) ? one : many}`
    );
  }
  return out
    .replace(/&/g, " and ")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/([.!?:;,])\s*\./g, "$1")
    .trim();
}
